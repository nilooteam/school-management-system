import { NextRequest } from "next/server";
import { db } from "@/lib/db";
import { requireUser, apiOk, apiErr, handleApiError, demoWriteBlock } from "@/lib/api";

/**
 * Legacy plaintext message history is intentionally not exposed through the
 * application API. Existing database rows are preserved for a separately
 * controlled migration/export; they are never represented as E2EE.
 */
export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    return apiErr(410, "مسیر قدیمی پیام‌رسان متنی غیرفعال است؛ برای پیام محرمانه از پیام‌رسان رمزگذاری‌شده استفاده کنید.", "E2EE_REQUIRED");
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireUser(req);
    return apiErr(410, "ارسال پیام بدون رمزگذاری سرتاسری غیرفعال شده است.", "E2EE_REQUIRED");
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
    if (!id) return apiErr(400, "شناسه لازم است.", "NO_ID");
    await db.message.deleteMany({ where: { id, senderId: me.id } });
    return apiOk({ ok: true });
  } catch (error) {
    return handleApiError(error);
  }
}
