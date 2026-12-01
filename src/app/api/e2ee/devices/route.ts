import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, readJson, rateLimit, demoWriteBlock } from "@/lib/api";
import { decodeBase64Url, verifyEd25519Proof } from "@/lib/e2ee";

export async function GET(req: NextRequest) {
  try {
    const me = await requireUser(req);
    const devices = await db.messageDevice.findMany({
      where: { userId: me.id },
      select: { id: true, label: true, status: true, createdAt: true, lastSeenAt: true, revokedAt: true },
      orderBy: { createdAt: "desc" },
    });
    return apiOk({ devices });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const me = await requireUser(req);
    const blocked = await demoWriteBlock(me);
    if (blocked) return blocked;
    if (!rateLimit(`e2ee:register:${me.id}`, 5, 60_000)) {
      return apiErr(429, "تعداد تلاش‌های ثبت دستگاه بیش از حد مجاز است.", "RATE_LIMITED");
    }

    const body = await readJson<{
      challengeId?: string;
      nonce?: string;
      label?: string;
      signingPublicKey?: string;
      mlsIdentity?: string;
      proofSignature?: string;
    }>(req);
    const challengeId = String(body.challengeId ?? "");
    const nonce = String(body.nonce ?? "");
    const label = String(body.label ?? "").trim().slice(0, 48);
    const publicKey = decodeBase64Url(body.signingPublicKey, 32);
    const signature = decodeBase64Url(body.proofSignature, 64);
    const mlsIdentity = String(body.mlsIdentity ?? "");

    if (!challengeId || !nonce || !label || !publicKey || !signature ||
        !mlsIdentity.startsWith(`${me.id}:`) || !/^[A-Za-z0-9:_-]{16,200}$/.test(mlsIdentity)) {
      return apiErr(400, "اطلاعات ثبت دستگاه معتبر نیست.", "BAD_INPUT");
    }

    const challenge = await db.messageDeviceChallenge.findFirst({
      where: { id: challengeId, userId: me.id, nonce, consumedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!challenge) return apiErr(400, "چالش ثبت دستگاه منقضی یا مصرف شده است.", "CHALLENGE_INVALID");

    const signedPayload = `bahar-e2ee-device-v1:${me.id}:${nonce}:${body.signingPublicKey}`;
    if (!(await verifyEd25519Proof(publicKey, signedPayload, signature))) {
      return apiErr(401, "اثبات مالکیت کلید دستگاه نامعتبر است.", "DEVICE_PROOF_INVALID");
    }

    const consumed = await db.messageDeviceChallenge.updateMany({
      where: { id: challenge.id, userId: me.id, consumedAt: null, expiresAt: { gt: new Date() } },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1) return apiErr(409, "این چالش قبلاً استفاده شده است.", "CHALLENGE_REPLAYED");

    const device = await db.messageDevice.create({
      data: { userId: me.id, label, signingPublicKey: body.signingPublicKey!, mlsIdentity, status: "ACTIVE" },
      select: { id: true, label: true, status: true, createdAt: true },
    });
    return apiOk({ device });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const me = await requireUser(req);
    const blocked = await demoWriteBlock(me);
    if (blocked) return blocked;
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!id) return apiErr(400, "شناسه دستگاه لازم است.", "NO_ID");

    const device = await db.messageDevice.findFirst({
      where: { id, userId: me.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (!device) return apiErr(404, "دستگاه فعال پیدا نشد.", "NOT_FOUND");

    const now = new Date();
    await db.messageDevice.update({
      where: { id: device.id },
      data: { status: "REVOKED", revokedAt: now },
    });
    await db.secureConversationMember.updateMany({
      where: { deviceId: device.id, leftAt: null },
      data: { leftAt: now },
    });
    await db.messageKeyPackage.deleteMany({ where: { deviceId: device.id, usedAt: null } });
    return apiOk({ ok: true, revokedDeviceId: device.id });
  } catch (error) {
    return handleApiError(error);
  }
}
