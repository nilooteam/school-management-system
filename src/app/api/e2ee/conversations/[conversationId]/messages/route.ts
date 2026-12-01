import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, readJson, rateLimit, demoWriteBlock } from "@/lib/api";
import { validOpaquePayload } from "@/lib/e2ee";

type RouteContext = { params: Promise<{ conversationId: string }> };

export async function GET(req: NextRequest, context: RouteContext) {
  try {
    const me = await requireUser(req);
    const { conversationId } = await context.params;
    const url = new URL(req.url);
    const deviceId = url.searchParams.get("deviceId") ?? "";
    const afterId = url.searchParams.get("afterId");
    if (!rateLimit(`e2ee:read:${me.id}`, 120, 60_000)) {
      return apiErr(429, "تعداد درخواست دریافت پیام بیش از حد مجاز است.", "RATE_LIMITED");
    }
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 50) || 50));

    const device = await db.messageDevice.findFirst({
      where: { id: deviceId, userId: me.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (!device) return apiErr(404, "دستگاه فعال پیدا نشد.", "DEVICE_NOT_FOUND");

    const membership = await db.secureConversationMember.findFirst({
      where: { conversationId, deviceId, userId: me.id, leftAt: null },
      select: { id: true },
    });
    if (!membership) return apiErr(403, "این دستگاه عضو گفتگوی رمزگذاری‌شده نیست.", "NOT_A_MEMBER");

    const cursorMessage = afterId
      ? await db.secureMessage.findFirst({ where: { id: afterId, conversationId }, select: { id: true } })
      : null;
    if (afterId && !cursorMessage) {
      return apiErr(400, "نشانگر صفحه‌بندی معتبر نیست.", "INVALID_CURSOR");
    }

    const messages = await db.secureMessage.findMany({
      where: { conversationId },
      ...(cursorMessage ? { cursor: { id: cursorMessage.id }, skip: 1 } : {}),
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: limit,
      select: {
        id: true, senderUserId: true, senderDeviceId: true, clientMessageId: true,
        epoch: true, wireFormat: true, ciphertext: true, createdAt: true,
      },
    });

    await db.messageDevice.update({ where: { id: deviceId }, data: { lastSeenAt: new Date() } });
    return apiOk({ messages });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const me = await requireUser(req);
    const blocked = await demoWriteBlock(me);
    if (blocked) return blocked;
    const { conversationId } = await context.params;
    if (!rateLimit(`e2ee:send:${me.id}`, 120, 60_000)) {
      return apiErr(429, "سرعت ارسال پیام بیش از حد مجاز است.", "RATE_LIMITED");
    }

    const body = await readJson<{
      deviceId?: string;
      clientMessageId?: string;
      epoch?: number;
      wireFormat?: string;
      ciphertext?: string;
    }>(req);
    const deviceId = String(body.deviceId ?? "");
    const clientMessageId = String(body.clientMessageId ?? "");
    const epoch = body.epoch;
    const wireFormat = body.wireFormat ?? "MLS_PRIVATE_MESSAGE";

    if (!deviceId || !/^[A-Za-z0-9_-]{16,80}$/.test(clientMessageId) ||
        !Number.isSafeInteger(epoch) || (epoch as number) < 0 ||
        !["MLS_PRIVATE_MESSAGE", "MLS_PUBLIC_MESSAGE"].includes(wireFormat) ||
        !validOpaquePayload(body.ciphertext, 64 * 1024)) {
      return apiErr(400, "بسته پیام رمزگذاری‌شده معتبر نیست.", "INVALID_CIPHERTEXT");
    }

    const device = await db.messageDevice.findFirst({
      where: { id: deviceId, userId: me.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (!device) return apiErr(404, "دستگاه فعال پیدا نشد.", "DEVICE_NOT_FOUND");

    const membership = await db.secureConversationMember.findFirst({
      where: { conversationId, deviceId, userId: me.id, leftAt: null },
      select: { id: true },
    });
    if (!membership) return apiErr(403, "این دستگاه عضو گفتگوی رمزگذاری‌شده نیست.", "NOT_A_MEMBER");

    const existing = await db.secureMessage.findUnique({
      where: { senderDeviceId_clientMessageId: { senderDeviceId: deviceId, clientMessageId } },
      select: { id: true, conversationId: true, createdAt: true },
    });
    if (existing) {
      if (existing.conversationId !== conversationId) {
        return apiErr(409, "شناسه پیام قبلاً در گفتگوی دیگری استفاده شده است.", "MESSAGE_ID_REUSED");
      }
      return apiOk({ message: { id: existing.id, createdAt: existing.createdAt }, duplicate: true });
    }

    const message = await db.secureMessage.create({
      data: {
        conversationId,
        senderUserId: me.id,
        senderDeviceId: deviceId,
        clientMessageId,
        epoch: epoch as number,
        wireFormat,
        ciphertext: body.ciphertext!,
      },
      select: { id: true, senderUserId: true, senderDeviceId: true, clientMessageId: true, epoch: true, wireFormat: true, ciphertext: true, createdAt: true },
    });
    await db.secureConversation.update({ where: { id: conversationId }, data: { updatedAt: new Date() } });
    return apiOk({ message, duplicate: false });
  } catch (error) {
    return handleApiError(error);
  }
}
