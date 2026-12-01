import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, readJson, rateLimit } from "@/lib/api";
import { canE2EEUsersCommunicate } from "@/lib/e2ee";

export async function POST(req: NextRequest) {
  try {
    const me = await requireUser(req);
    if (!rateLimit(`e2ee:claim:${me.id}`, 20, 60_000)) {
      return apiErr(429, "درخواست دریافت بسته کلید بیش از حد مجاز است.", "RATE_LIMITED");
    }
    const body = await readJson<{ userId?: string }>(req);
    const userId = String(body.userId ?? "");
    if (!userId || !(await canE2EEUsersCommunicate(me, userId))) {
      return apiErr(403, "اجازه ایجاد گفتگوی رمزگذاری‌شده با این کاربر را ندارید.", "FORBIDDEN");
    }

    const devices = await db.messageDevice.findMany({
      where: { userId, status: "ACTIVE" },
      select: { id: true, label: true, mlsIdentity: true, signingPublicKey: true },
      orderBy: { createdAt: "asc" },
    });
    const claimed: Array<{ keyPackageId: string; deviceId: string; deviceLabel: string; mlsIdentity: string; signingPublicKey: string; keyPackage: string; expiresAt: Date }> = [];
    const now = new Date();

    for (const device of devices) {
      const candidate = await db.messageKeyPackage.findFirst({
        where: { deviceId: device.id, claimedAt: null, usedAt: null, expiresAt: { gt: now } },
        orderBy: { createdAt: "asc" },
        select: { id: true, package: true, expiresAt: true },
      });
      if (!candidate) continue;

      const result = await db.messageKeyPackage.updateMany({
        where: { id: candidate.id, claimedAt: null, usedAt: null, expiresAt: { gt: now } },
        data: { claimedAt: new Date() },
      });
      if (result.count === 1) {
        claimed.push({
          keyPackageId: candidate.id,
          deviceId: device.id,
          deviceLabel: device.label,
          mlsIdentity: device.mlsIdentity ?? "",
          signingPublicKey: device.signingPublicKey,
          keyPackage: candidate.package,
          expiresAt: candidate.expiresAt,
        });
      }
    }

    return apiOk({ keyPackages: claimed });
  } catch (error) {
    return handleApiError(error);
  }
}
