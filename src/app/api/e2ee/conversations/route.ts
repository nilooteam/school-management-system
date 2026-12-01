import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, readJson, rateLimit, demoWriteBlock } from "@/lib/api";
import { canE2EEUsersCommunicate, decodeBase64Url, validOpaquePayload } from "@/lib/e2ee";

type WelcomeInput = { deviceId: string; ciphertext: string };

export async function GET(req: NextRequest) {
  try {
    const me = await requireUser(req);
    const deviceId = new URL(req.url).searchParams.get("deviceId") ?? "";
    if (!deviceId) return apiErr(400, "شناسه دستگاه لازم است.", "DEVICE_REQUIRED");

    const device = await db.messageDevice.findFirst({
      where: { id: deviceId, userId: me.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (!device) return apiErr(404, "دستگاه فعال پیدا نشد.", "DEVICE_NOT_FOUND");

    const memberships = await db.secureConversationMember.findMany({
      where: { deviceId, userId: me.id, leftAt: null },
      include: {
        conversation: {
          select: {
            id: true, mlsGroupId: true, kind: true, createdAt: true, updatedAt: true,
            members: {
              where: { leftAt: null },
              select: { userId: true, user: { select: { firstName: true, lastName: true, role: true } } },
            },
          },
        },
      },
      orderBy: { conversation: { updatedAt: "desc" } },
    });

    return apiOk({ conversations: memberships.map((m) => m.conversation) });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireUser(req);
    const blocked = await demoWriteBlock(me);
    if (blocked) return blocked;
    if (!rateLimit(`e2ee:conversation:create:${me.id}`, 10, 60_000)) {
      return apiErr(429, "تعداد ساخت گفتگو بیش از حد مجاز است.", "RATE_LIMITED");
    }

    const body = await readJson<{
      kind?: "DIRECT" | "GROUP";
      mlsGroupId?: string;
      creatorDeviceId?: string;
      memberUserIds?: string[];
      welcomeMessages?: WelcomeInput[];
    }>(req);
    const kind = body.kind === "GROUP" ? "GROUP" : body.kind === "DIRECT" ? "DIRECT" : "";
    const mlsGroupId = String(body.mlsGroupId ?? "");
    const creatorDeviceId = String(body.creatorDeviceId ?? "");
    const memberUserIds = [...new Set((body.memberUserIds ?? []).filter((id): id is string => typeof id === "string" && id.length > 0))];
    const welcomes = body.welcomeMessages ?? [];

    if (!kind || !decodeBase64Url(mlsGroupId, 32) || !creatorDeviceId ||
        memberUserIds.length < 2 || memberUserIds.length > 50 || !memberUserIds.includes(me.id) ||
        (kind === "DIRECT" && memberUserIds.length !== 2) ||
        !Array.isArray(welcomes) || welcomes.length > 200) {
      return apiErr(400, "اطلاعات ساخت گفتگوی رمزگذاری‌شده معتبر نیست.", "BAD_INPUT");
    }

    const creatorDevice = await db.messageDevice.findFirst({
      where: { id: creatorDeviceId, userId: me.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (!creatorDevice) return apiErr(403, "دستگاه فرستنده متعلق به شما یا فعال نیست.", "DEVICE_FORBIDDEN");

    for (const userId of memberUserIds) {
      if (userId !== me.id && !(await canE2EEUsersCommunicate(me, userId))) {
        return apiErr(403, "اجازه افزودن یکی از اعضا به گفتگوی رمزگذاری‌شده را ندارید.", "MEMBER_FORBIDDEN");
      }
    }

    const activeDevices = await db.messageDevice.findMany({
      where: { userId: { in: memberUserIds }, status: "ACTIVE" },
      select: { id: true, userId: true },
    });
    const creatorIsPresent = activeDevices.some((device) => device.id === creatorDeviceId && device.userId === me.id);
    if (!creatorIsPresent) return apiErr(409, "دستگاه سازنده در فهرست دستگاه‌های فعال نیست.", "DEVICE_STATE_CHANGED");

    const welcomeByDevice = new Map<string, string>();
    for (const item of welcomes) {
      if (!item || typeof item.deviceId !== "string" || !validOpaquePayload(item.ciphertext, 32 * 1024) ||
          welcomeByDevice.has(item.deviceId)) {
        return apiErr(400, "یکی از پیام‌های دعوت رمزگذاری‌شده نامعتبر است.", "INVALID_WELCOME");
      }
      welcomeByDevice.set(item.deviceId, item.ciphertext);
    }

    const invitedDevices = activeDevices.filter((device) => device.id !== creatorDeviceId);
    if (welcomeByDevice.size !== invitedDevices.length ||
        invitedDevices.some((device) => !welcomeByDevice.has(device.id)) ||
        [...welcomeByDevice.keys()].some((id) => !invitedDevices.some((device) => device.id === id))) {
      return apiErr(409, "برای تمام دستگاه‌های دیگر اعضا باید پیام دعوت رمزگذاری‌شده وجود داشته باشد.", "WELCOME_SET_MISMATCH");
    }

    // Every invited device must have had a one-time MLS KeyPackage claimed.
    for (const device of invitedDevices) {
      const claimedPackage = await db.messageKeyPackage.findFirst({
        where: { deviceId: device.id, claimedAt: { not: null }, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (!claimedPackage) {
        return apiErr(409, "یکی از دستگاه‌های اعضا هنوز بسته کلید یک‌بارمصرف معتبر ندارد.", "KEY_PACKAGE_REQUIRED");
      }
    }

    const conversationId = crypto.randomUUID();
    const conversation = await db.secureConversation.create({
      data: {
        id: conversationId,
        mlsGroupId,
        kind,
        createdById: me.id,
        members: {
          create: activeDevices.map((device) => ({
            userId: device.userId,
            deviceId: device.id,
          })),
        },
        invites: {
          create: invitedDevices.map((device) => ({
            deviceId: device.id,
            welcomeCiphertext: welcomeByDevice.get(device.id)!,
          })),
        },
      },
      select: { id: true, mlsGroupId: true, kind: true, createdAt: true },
    });

    return apiOk({ conversation });
  } catch (error) {
    return handleApiError(error);
  }
}
