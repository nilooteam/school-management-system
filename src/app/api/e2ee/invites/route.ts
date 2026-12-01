import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, readJson, rateLimit } from "@/lib/api";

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

    const invites = await db.secureConversationInvite.findMany({
      where: { deviceId, consumedAt: null },
      include: {
        conversation: {
          select: {
            id: true, mlsGroupId: true, kind: true,
            members: {
              where: { leftAt: null },
              select: {
                userId: true,
                device: { select: { id: true, mlsIdentity: true, signingPublicKey: true, status: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "asc" },
    });
    await db.secureConversationInvite.updateMany({
      where: { deviceId, consumedAt: null, claimedAt: null },
      data: { claimedAt: new Date() },
    });

    return apiOk({
      invites: invites.map((invite) => ({
        id: invite.id,
        conversation: invite.conversation,
        welcomeCiphertext: invite.welcomeCiphertext,
        createdAt: invite.createdAt,
      })),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireUser(req);
    if (!rateLimit(`e2ee:invite:ack:${me.id}`, 60, 60_000)) {
      return apiErr(429, "تعداد تأیید دعوت بیش از حد مجاز است.", "RATE_LIMITED");
    }
    const body = await readJson<{ inviteId?: string; deviceId?: string }>(req);
    const inviteId = String(body.inviteId ?? "");
    const deviceId = String(body.deviceId ?? "");
    if (!inviteId || !deviceId) return apiErr(400, "شناسه دعوت و دستگاه لازم است.", "BAD_INPUT");

    const device = await db.messageDevice.findFirst({
      where: { id: deviceId, userId: me.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (!device) return apiErr(404, "دستگاه فعال پیدا نشد.", "DEVICE_NOT_FOUND");

    const result = await db.secureConversationInvite.updateMany({
      where: { id: inviteId, deviceId, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (result.count !== 1) return apiErr(404, "دعوت فعال پیدا نشد یا قبلاً تأیید شده است.", "INVITE_NOT_FOUND");
    return apiOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
