import { apiOk } from "@/lib/api";

/**
 * GET /api/version — شناسه نسخه منتشرشده (عمومی؛ هیچ داده حساسی ندارد)
 * مقدار commit در زمان Build از متغیر NEXT_PUBLIC_BAHAR_COMMIT تزریق می‌شود
 * و در Workflow دیپلوی با GITHUB_SHA پر می‌شود؛ پایش خودکار انتشار با همین
 * مسیر، نسخه زنده را با HEAD شاخه main مقایسه می‌کند.
 */
export const dynamic = "force-dynamic";

export async function GET() {
  return apiOk({
    commit: process.env.NEXT_PUBLIC_BAHAR_COMMIT ?? "unknown",
    builtAt: process.env.NEXT_PUBLIC_BAHAR_BUILT_AT ?? "unknown",
  });
}
