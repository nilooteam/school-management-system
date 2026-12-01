import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, rateLimit } from "@/lib/api";
import { bytesToBase64Url } from "@/lib/e2ee";

export async function POST(req: NextRequest) {
  try {
    const me = await requireUser(req);
    if (!rateLimit(`e2ee:challenge:${me.id}`, 10, 60_000)) {
      return apiErr(429, "درخواست‌های ثبت دستگاه بیش از حد مجاز است.", "RATE_LIMITED");
    }

    const random = crypto.getRandomValues(new Uint8Array(32));
    const nonce = bytesToBase64Url(random);
    const expiresAt = new Date(Date.now() + 5 * 60_000);

    await db.messageDeviceChallenge.deleteMany({
      where: { userId: me.id, OR: [{ expiresAt: { lt: new Date() } }, { consumedAt: { not: null } }] },
    });
    const challenge = await db.messageDeviceChallenge.create({
      data: { userId: me.id, nonce, expiresAt },
      select: { id: true, nonce: true, expiresAt: true },
    });

    return apiOk({ challenge });
  } catch (error) {
    return handleApiError(error);
  }
}
