-- بهار فقط فارسی را پشتیبانی می‌کند.
-- حذف ترجیح زبان کاربران و بسته‌های ترجمهٔ قابل‌نصب.
DROP TABLE IF EXISTS "LanguagePack";
ALTER TABLE "User" DROP COLUMN "langCode";
