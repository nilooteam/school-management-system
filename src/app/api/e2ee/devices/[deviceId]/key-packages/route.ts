import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, readJson, rateLimit, demoWriteBlock } from "@/lib/api";
import { sha256Base64Url, validOpaquePayload } from "@/lib/e2ee";

type RouteContext = { params: Promise<{ deviceId: string }> };

export async function POST(req: NextRequest, context: RouteContext) {
  try {
    const me = await requireUser(req);
    const blocked = await demoWriteBlock(me);
    if (blocked) return blocked;
    const { deviceId } = await context.params;
    if (!rateLimit(`e2ee:keypackage:${deviceId}`, 30, 60_000)) {
      return apiErr(429, "تعداد بارگذاری بسته‌های کلید بیش از حد مجاز است.", "RATE_LIMITED");
    }

    const body = await readJson<{ keyPackage?: string; expiresAt?: string }>(req);
    if (!validOpaquePayload(body.keyPackage, 16 * 1024)) {
      return apiErr(400, "بسته کلید رمزنگاری قالب یا اندازه معتبری ندارد.", "INVALID_KEY_PACKAGE");
    }
    const expiresAt = new Date(String(body.expiresAt ?? ""));
    const now = new Date();
    if (Number.isNaN(expiresAt.getTime()) || expiresAt <= now || expiresAt.getTime() > now.getTime() + 7 * 24 * 60 * 60_000) {
      return apiErr(400, "اعتبار بسته کلید باید حداکثر هفت روز باشد.", "INVALID_EXPIRY");
    }

    const device = await db.messageDevice.findFirst({
      where: { id: deviceId, userId: me.id, status: "ACTIVE" },
      select: { id: true },
    });
    if (!device) return apiErr(404, "دستگاه فعال پیدا نشد.", "DEVICE_NOT_FOUND");

    const packageHash = await sha256Base64Url(body.keyPackage!);
    const keyPackage = await db.messageKeyPackage.create({
      data: { deviceId, package: body.keyPackage!, packageHash, expiresAt },
      select: { id: true, expiresAt: true, createdAt: true },
    });
    return apiOk({ keyPackage });
  } catch (error) {
    return handleApiError(error);
  }
}
