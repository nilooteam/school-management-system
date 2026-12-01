import { SITE_CATALOG, LONG_CATALOG } from "@/lib/langs";

// پشتیبانی زبانی بهار به‌صورت ثابت فارسی است؛ هیچ کوکی، مرورگر یا انتخاب کاربر خوانده نمی‌شود.
export const SITE_LANGS = [{ code: "fa", nativeName: "فارسی", direction: "rtl" as const }];

export async function siteStringsFor(_code?: string) {
  return { code: "fa", direction: "rtl" as const, siteStrings: SITE_CATALOG };
}

export async function longStringsFor(_code?: string) {
  return { code: "fa", longStrings: LONG_CATALOG };
}
