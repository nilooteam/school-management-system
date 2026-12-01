import { NextRequest } from "next/server";
import { requireUser, apiErr, handleApiError } from "@/lib/api";

/** Legacy thread previews could expose plaintext snippets; disable them. */
export async function GET(req: NextRequest) {
  try {
    await requireUser(req);
    return apiErr(410, "پیش‌نمایش پیام‌های قدیمی غیرفعال است؛ فهرست گفتگوها از مسیر رمزگذاری‌شده دریافت می‌شود.", "E2EE_REQUIRED");
  } catch (error) {
    return handleApiError(error);
  }
}
