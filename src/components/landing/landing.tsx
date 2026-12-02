"use client";

import { useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion } from "framer-motion";
import {
  Sparkles, Users, MessageCircle, Smartphone, Monitor, Globe,
  GraduationCap, ChevronDown, ArrowLeft, School, BookOpen, CalendarDays, ClipboardCheck,
  BarChart3, BellRing, Send, Lock, Check, Menu, FileText, Map, Download,
  ServerCog, DatabaseBackup, Grid3X3,
} from "lucide-react";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { SITE_CATALOG, LONG_CATALOG } from "@/lib/langs";
import { faNumber } from "@/lib/persian";

const NAV = [
  { href: "#features", key: "site.nav.features" },
  { href: "#roles", key: "site.nav.roles" },
  { href: "/blog", key: "site.nav.blog", link: true },
  { href: "#faq", key: "site.nav.faq" },
];

const FEATURE_TILES = [
  { icon: Globe, tKey: "site.feat.web.t", dKey: "site.feat.web.d" },
  { icon: Smartphone, tKey: "site.feat.android.t", dKey: "site.feat.android.d" },
  { icon: Monitor, tKey: "site.feat.windows.t", dKey: "site.feat.windows.d" },
  { icon: Lock, tKey: "site.feat.security.t", dKey: "site.feat.security.d" },
];

const MODULES = [
  { icon: Users, key: "students", tKey: "site.mod.students.t", dKey: "site.mod.students.d" },
  { icon: GraduationCap, key: "teachers", tKey: "site.mod.teachers.t", dKey: "site.mod.teachers.d" },
  { icon: School, key: "classes", tKey: "site.mod.classes.t", dKey: "site.mod.classes.d" },
  { icon: CalendarDays, key: "schedule", tKey: "site.mod.schedule.t", dKey: "site.mod.schedule.d" },
  { icon: ClipboardCheck, key: "attendance", tKey: "site.mod.attendance.t", dKey: "site.mod.attendance.d" },
  { icon: BarChart3, key: "grades", tKey: "site.mod.grades.t", dKey: "site.mod.grades.d" },
  { icon: FileText, key: "monthly", tKey: "site.mod.monthly.t", dKey: "site.mod.monthly.d" },
  { icon: BookOpen, key: "assignments", tKey: "site.mod.assignments.t", dKey: "site.mod.assignments.d" },
  { icon: Sparkles, key: "events", tKey: "site.mod.events.t", dKey: "site.mod.events.d" },
  { icon: BellRing, key: "notices", tKey: "site.mod.notices.t", dKey: "site.mod.notices.d" },
  { icon: MessageCircle, key: "messenger", tKey: "site.mod.messenger.t", dKey: "site.mod.messenger.d" },
  { icon: Send, key: "shad", tKey: "site.mod.shad.t", dKey: "site.mod.shad.d" },
  { icon: Globe, key: "site", tKey: "site.mod.site.t", dKey: "site.mod.site.d" },
  { icon: Map, key: "map", tKey: "site.mod.map.t", dKey: "site.mod.map.d" },
  { icon: Sparkles, key: "finance", tKey: "site.mod.finance.t", dKey: "site.mod.finance.d" },
  { icon: Users, key: "support", tKey: "site.mod.support.t", dKey: "site.mod.support.d" },
];

const ROLES = [
  {
    tKey: "site.role.admin.t", tone: "soft" as const, icon: ServerCog,
    capKeys: ["site.role.admin.c1", "site.role.admin.c2", "site.role.admin.c3"],
  },
  {
    tKey: "site.role.manager.t", tone: "spring" as const, icon: School,
    capKeys: ["site.role.manager.c1", "site.role.manager.c2", "site.role.manager.c3", "site.role.manager.c4"],
  },
  {
    tKey: "site.role.deputy.t", tone: "soft" as const, icon: Users,
    capKeys: ["site.role.deputy.c1", "site.role.deputy.c2", "site.role.deputy.c3"],
  },
  {
    tKey: "site.role.teacher.t", tone: "soft" as const, icon: BookOpen,
    capKeys: ["site.role.teacher.c1", "site.role.teacher.c2", "site.role.teacher.c3"],
  },
  {
    tKey: "site.role.student.t", tone: "soft" as const, icon: GraduationCap,
    capKeys: ["site.role.student.c1", "site.role.student.c2", "site.role.student.c3"],
  },
  {
    tKey: "site.role.parent.t", tone: "soft" as const, icon: MessageCircle,
    capKeys: ["site.role.parent.c1", "site.role.parent.c2", "site.role.parent.c3"],
  },
];

// FAQ — شاد فقط ایران: shadOnly = آیتم کاملاً مخفی، aNoShad = پاسخ بدون شاد
// پرسش‌ها از کاتالوگ سایت و پاسخ‌های بلند از کاتالوگ LONG ترجمه می‌شوند (fallback فارسی).
const FAQS: Array<{
  q: string;
  qKey: string;
  a: string;
  aKey: string;
  shadOnly?: boolean;
  aNoShad?: string;
  aNoShadKey?: string;
}> = [
  {
    q: "چطور وارد حسابم می‌شوم؟",
    qKey: "site.faq.q1",
    aKey: "long.faq.a1",
    a: "نام کاربری شما «کد ملی» است و رمز عبور به‌صورت تصادفی توسط سامانه ساخته می‌شود و از طریق پیام‌رسان شاد به شماره ثبت‌شده شما ارسال می‌گردد. برای همه کاربران — از مدیر مدرسه تا دانش‌آموز — روش ورود یکسان است. بعد از ورود اول، از بخش پروفایل رمز خود را تغییر دهید؛ این کار برای امنیت حساب الزامی است.",
    aNoShadKey: "long.faq.a1NoShad",
    aNoShad:
      "نام کاربری شما «کد ملی» است و رمز عبور به‌صورت تصادفی توسط سامانه ساخته می‌شود و مدیر مدرسه آن را به شما تحویل می‌دهد. برای همه کاربران — از مدیر مدرسه تا دانش‌آموز — روش ورود یکسان است. بعد از ورود اول، از بخش پروفایل رمز خود را تغییر دهید؛ این کار برای امنیت حساب الزامی است.",
  },
  {
    q: "رمزم را فراموش کردم، چه کار کنم؟",
    qKey: "site.faq.q2",
    aKey: "long.faq.a2",
    a: "با مدیر مدرسه خود تماس بگیرید. مدیر از پنل کاربران می‌تواند برای شما رمز جدید تصادفی بسازد و آن را از طریق شاد برایتان ارسال کند. رمزها به‌صورت رمزنگاری‌شده ذخیره می‌شوند و هیچ‌کس — حتی مدیر — رمز فعلی شما را نمی‌بیند؛ فقط امکان ساخت رمز جدید وجود دارد.",
    aNoShadKey: "long.faq.a2NoShad",
    aNoShad:
      "با مدیر مدرسه خود تماس بگیرید. مدیر از پنل کاربران می‌تواند برای شما رمز جدید تصادفی بسازد و آن را به شما تحویل دهد. رمزها به‌صورت رمزنگاری‌شده ذخیره می‌شوند و هیچ‌کس — حتی مدیر — رمز فعلی شما را نمی‌بیند؛ فقط امکان ساخت رمز جدید وجود دارد.",
  },
  {
    q: "چرا پیام‌رسان بهار محدود است؟",
    qKey: "site.faq.q3",
    aKey: "long.faq.a3",
    a: "پیام‌رسان داخلی فقط برای پیام‌های کوتاه و سبک طراحی شده تا سرور سامانه همیشه سریع بماند. برای ارسال فایل، عکس و محتوای حجیم، از پیام‌رسان شاد استفاده کنید؛ بهار در پیام‌رسان داخلی همین نکته را به شما یادآوری می‌کند.",
    aNoShadKey: "long.faq.a3NoShad",
    aNoShad:
      "پیام‌رسان داخلی فقط برای پیام‌های کوتاه و سبک طراحی شده تا سرور سامانه همیشه سریع بماند. برای ارسال فایل، عکس و محتوای حجیم، از ابزارهای ارتباطی رایج استفاده کنید؛ بهار در پیام‌رسان داخلی همین نکته را به شما یادآوری می‌کند.",
  },
  {
    q: "بهار روی چه پلتفرم‌هایی کار می‌کند؟",
    qKey: "site.faq.q4",
    aKey: "long.faq.a4",
    a: "نسخه وب در همه مرورگرها اجرا می‌شود و همین نسخه به‌صورت اپلیکیشن روی اندروید و ویندوز نصب می‌شود؛ یعنی یک حساب، سه پلتفرم. نسخه اندروید همچنین به‌صورت فایل APK مستقل در اختیار مدرسه قرار می‌گیرد.",
  },
  {
    q: "رمز عبور تصادفی چقدر امن است؟",
    qKey: "site.faq.q5",
    aKey: "long.faq.a5",
    a: "رمزها با مولد امن رمزنگاری ساخته و به‌صورت هش ذخیره می‌شوند. بعد از چند تلاش ناموفق، حساب موقتاً قفل می‌شود و تغییر رمز پس از ورود اول الزامی است. بهار هیچ رمزی را به‌صورت متن ساده نگه نمی‌دارد.",
  },
  {
    q: "اطلاعات دانش‌آموز و ولی در پرونده چه چیزهایی است؟",
    qKey: "site.faq.q6",
    aKey: "long.faq.a6",
    a: "پرونده دانش‌آموز شامل اطلاعات کامل خود او و همچنین اطلاعات کامل ولی (نام، کد ملی، شماره تماس و شماره شاد) است. پرونده معلمان، معاونین و مدیران نیز اطلاعات کامل خودشان را دارد. دسترسی به هر پرونده فقط برای نقش‌های مجاز انجام می‌شود.",
    aNoShadKey: "long.faq.a6NoShad",
    aNoShad:
      "پرونده دانش‌آموز شامل اطلاعات کامل خود او و همچنین اطلاعات کامل ولی (نام، کد ملی و شماره تماس) است. پرونده معلمان، معاونین و مدیران نیز اطلاعات کامل خودشان را دارد. دسترسی به هر پرونده فقط برای نقش‌های مجاز انجام می‌شود.",
  },
  {
    q: "دسترسی معاون و معلم چگونه تعیین می‌شود؟",
    qKey: "site.faq.q7",
    aKey: "long.faq.a7",
    a: "مدیر مدرسه هنگام ساخت یا ویرایش هر معاون و معلم، دقیقاً مشخص می‌کند به چه بخش‌هایی دسترسی داشته باشد؛ مثل ثبت نمرات، حضور و غیاب، مدیریت دانش‌آموزان یا رویدادها. هر تغییر دسترسی بلافاصله اعمال می‌شود و در گزارش فعالیت ثبت می‌گردد.",
  },
  {
    q: "ارسال رمز با شاد چگونه انجام می‌شود؟",
    qKey: "site.faq.q8",
    aKey: "long.faq.a8",
    a: "مدیر مدرسه یک‌بار حساب شاد خود را به سامانه متصل می‌کند؛ از آن پس بهار نام کاربری و رمز هر کاربر جدید را به شماره شاد ثبت‌شده او می‌فرستد. این فقط یک امکان جانبی برای راحتی کار است و در صورت عدم اتصال، مدیر رمز را از راه دیگری به کاربر می‌رساند.",
    shadOnly: true,
  },
  {
    q: "آیا امکان نصب نسخه اندروید به‌صورت APK وجود دارد؟",
    qKey: "site.faq.q9",
    aKey: "long.faq.a9",
    a: "بله. علاوه بر نصب مستقیم از مرورگر، فایل پروژه اندرویدی بهار در اختیار مدرسه قرار می‌گیرد که با اندروید استودیو به‌راحتی به APK تبدیل می‌شود؛ بدون نیاز به گوگل‌پلی.",
  },
  {
    q: "کارنامه ماهانه چیست؟",
    qKey: "site.faq.q10",
    aKey: "long.faq.a10",
    a: "در کنار کارنامه نهایی، بهار هر ماه یک خلاصه عملکرد برای هر دانش‌آموز می‌سازد: میانگین نمرات همان ماه، روزهای حضور و غیبت و تکالیف آن ماه. این خلاصه برای دانش‌آموز و ولی در بخش نمرات نمایش داده می‌شود تا روند پیشرفت ماه‌به‌ماه دیده شود.",
  },
];

function Faq({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="b-card-sm p-5 md:p-6">
      <button
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-4 text-end cursor-pointer"
        aria-expanded={open}
      >
        <span className="font-bold text-[16px] md:text-base">{q}</span>
        <ChevronDown
          className={`w-5 h-5 text-steel shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div
        className={`grid transition-all duration-300 ease-in-out ${open ? "grid-rows-[1fr] pt-3" : "grid-rows-[0fr]"}`}
      >
        <div className="overflow-hidden">
          <p className="t-sm text-steel">{a}</p>
        </div>
      </div>
    </div>
  );
}

export function Landing({
  isLoggedIn,
  androidUrl,
  windowsUrl,
  shadEnabled = true,
}: {
  isLoggedIn: boolean;
  androidUrl?: string | null;
  windowsUrl?: string | null;
  /** شاد فقط برای بسته ایران — سایر ریجن‌ها هیچ نامی از آن ندارند */
  shadEnabled?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);

  // جملهٔ سایت: ترجمهٔ بسته، وگرنه فارسی پایه، وگرنه خودِ کلید
  const t = (key: string): string => SITE_CATALOG[key] ?? key;
  const lt = (key: string): string | undefined => LONG_CATALOG[key];

  // شاد خاموش → ماژول جایگزین خنثی (شبکه ۱۶تایی و عنوان بخش دست‌نخورده)
  const modules = shadEnabled
    ? MODULES
    : MODULES.map((m) =>
        m.key === "shad"
          ? { icon: DatabaseBackup, key: "backup", tKey: "site.mod.backup.t", dKey: "site.mod.backup.d" }
          : m
      );

  // شاد خاموش → حذف سوال اختصاصی شاد و جایگزینی پاسخ‌های دارای شاد
  const faqs = shadEnabled
    ? FAQS
    : FAQS.filter((f) => !f.shadOnly).map((f) => (f.aNoShad ? { ...f, a: f.aNoShad, aKey: f.aNoShadKey ?? f.aKey } : f));

  const platformLink = (url?: string | null) => (url && url.startsWith("http") ? url : "/introduce");

  return (
    <div data-bahar-home className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header data-bahar-site-header className="sticky top-0 z-50 bg-background border-b border-hairline-soft">
        <div className="max-w-6xl mx-auto px-4 md:px-6 h-16 flex items-center justify-between gap-3">
          <Link href="/" className="flex items-center gap-2.5 shrink-0" aria-label="بهار">
            <Image src="/logo.svg" alt={t("site.footer.logoAlt")} width={34} height={34} priority />
            <span className="flex flex-col leading-none">
              <span className="text-[22px] font-bold tracking-tight">بهار</span>
              <span className="text-[12px] text-steel font-medium hidden sm:block">{t("site.brand.tagline")}</span>
            </span>
          </Link>

          <nav className="hidden md:flex items-center gap-2">
            {NAV.map((n) =>
              n.href.startsWith("/") ? (
                <Link key={n.href} href={n.href} className="b-pill-tab">{t(n.key)}</Link>
              ) : (
                <a key={n.href} href={n.href} className="b-pill-tab">{t(n.key)}</a>
              )
            )}
          </nav>

          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            <Link href={isLoggedIn ? "/app" : "/login"} className="b-btn b-btn-ink b-btn-sm">
              {isLoggedIn ? t("site.panel") : t("site.login")}
            </Link>
            {/* منو: فقط موبایل */}
            <button
              className="b-only-mobile md:hidden b-btn b-btn-ghost !p-0 w-10 h-10 !min-h-10"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label={t("site.nav.menu")}
              aria-expanded={menuOpen}
            >
              {menuOpen ? <ChevronDown className="w-5 h-5 rotate-180" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="md:hidden border-t border-hairline-soft px-4 py-3 flex flex-col gap-2 bg-background">
            {NAV.map((n) =>
              n.href.startsWith("/") ? (
                <Link key={n.href} href={n.href} onClick={() => setMenuOpen(false)} className="b-pill-tab justify-center">{t(n.key)}</Link>
              ) : (
                <a key={n.href} href={n.href} onClick={() => setMenuOpen(false)} className="b-pill-tab justify-center">{t(n.key)}</a>
              )
            )}
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Editorial hero — بازچینی ساختاری تجربه عمومی */}
        <section data-bahar-hero className="relative isolate overflow-hidden">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
            <div className="absolute -top-40 end-[-8rem] h-[34rem] w-[34rem] rounded-full bg-spring/10 blur-3xl" />
            <div className="absolute bottom-[-14rem] start-[-8rem] h-[30rem] w-[30rem] rounded-full bg-sky-400/10 blur-3xl" />
            <div className="absolute inset-0 opacity-[0.14]" style={{ backgroundImage: "radial-gradient(var(--spring) 0.7px, transparent 0.7px)", backgroundSize: "22px 22px" }} />
          </div>

          <div className="relative mx-auto grid w-full max-w-[82rem] items-center gap-12 px-4 py-14 md:px-6 md:py-20 lg:min-h-[44rem] lg:grid-cols-[0.9fr_1.1fr] lg:gap-14 lg:py-24">
            <div className="relative z-10 max-w-2xl">
              <span className="inline-flex min-h-9 items-center gap-2 rounded-full border border-spring/20 bg-spring-tint px-4 py-2 text-xs font-extrabold text-spring-deep">
                <Sparkles className="h-4 w-4" />
                {t("site.hero.badge")}
              </span>

              <h1 className="mt-7 max-w-[12ch] text-[clamp(2.65rem,5.4vw,5.35rem)] font-black leading-[1.28] tracking-[-0.045em] text-foreground">
                {t("site.hero.title")}
              </h1>
              <p className="mt-6 max-w-xl text-base leading-[2.15] text-steel md:text-lg">
                {t("site.hero.sub")}
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link href="/introduce" className="b-btn b-btn-ink b-btn-lg !min-h-12 !rounded-full !px-7 shadow-lg shadow-spring/20">
                  {t("site.intro")}
                  <ArrowLeft className="h-4 w-4 flip-rtl" />
                </Link>
                <Link href={isLoggedIn ? "/app" : "/login"} className="b-btn b-btn-outline b-btn-lg !min-h-12 !rounded-full !px-6">
                  {isLoggedIn ? t("site.panel") : t("site.login")}
                </Link>
              </div>

              <div className="mt-9 flex flex-wrap items-center gap-x-6 gap-y-3 border-t border-hairline-soft pt-6 text-sm font-bold text-steel">
                <span className="inline-flex items-center gap-2"><Globe className="h-4 w-4 text-spring" />{t("site.hero.web")}</span>
                <a href={platformLink(androidUrl)} {...(androidUrl ? { target: "_blank", rel: "noreferrer" } : {})} className="inline-flex items-center gap-2 transition-colors hover:text-spring-deep">
                  <Smartphone className="h-4 w-4 text-spring" />{t("site.hero.android")}{androidUrl && <Download className="h-3.5 w-3.5" />}
                </a>
                <a href={platformLink(windowsUrl)} {...(windowsUrl ? { target: "_blank", rel: "noreferrer" } : {})} className="inline-flex items-center gap-2 transition-colors hover:text-spring-deep">
                  <Monitor className="h-4 w-4 text-spring" />{t("site.hero.windows")}{windowsUrl && <Download className="h-3.5 w-3.5" />}
                </a>
              </div>
            </div>

            <motion.div
              initial={{ opacity: 0, y: 22, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.65, ease: "easeOut" }}
              className="relative mx-auto w-full max-w-[48rem] lg:max-w-none"
            >
              <div aria-hidden="true" className="absolute -inset-5 rounded-[2.7rem] border border-spring/15 bg-spring/5 rotate-2" />
              <div className="relative overflow-hidden rounded-[1.7rem] border border-hairline-soft bg-card shadow-[0_34px_100px_-42px_rgba(37,99,235,0.38)] md:rounded-[2rem]">
                <div className="flex items-center justify-between gap-4 border-b border-hairline-soft px-4 py-4 md:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-spring text-white shadow-md shadow-spring/20">
                      <School className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-foreground">فضای کاری بهار</p>
                      <p className="mt-0.5 text-[11px] text-steel">پیش‌نمایش محیط سامانه</p>
                    </div>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-spring-tint px-3 py-1.5 text-[11px] font-extrabold text-spring-deep">
                    <span className="h-1.5 w-1.5 rounded-full bg-spring" />
                    نمونه نمایشی
                  </span>
                </div>

                <div className="grid min-h-[22rem] grid-cols-[3.6rem_1fr] sm:grid-cols-[9.5rem_1fr]">
                  <aside className="border-e border-hairline-soft bg-cloud/70 p-2 sm:p-3">
                    <div className="mb-4 hidden rounded-xl bg-card px-3 py-2 text-[11px] font-extrabold text-steel sm:block">دسترسی سریع</div>
                    <div className="flex flex-col gap-2">
                      <div className="flex items-center justify-center gap-2 rounded-xl bg-spring px-2 py-2.5 text-white sm:justify-start">
                        <BarChart3 className="h-4 w-4 shrink-0" />
                        <span className="hidden truncate text-[11px] font-bold sm:inline">نمای کلی</span>
                      </div>
                      <div className="flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-steel sm:justify-start">
                        <Users className="h-4 w-4 shrink-0" />
                        <span className="hidden truncate text-[11px] font-bold sm:inline">کاربران</span>
                      </div>
                      <div className="flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-steel sm:justify-start">
                        <CalendarDays className="h-4 w-4 shrink-0" />
                        <span className="hidden truncate text-[11px] font-bold sm:inline">برنامه‌ها</span>
                      </div>
                      <div className="flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-steel sm:justify-start">
                        <ClipboardCheck className="h-4 w-4 shrink-0" />
                        <span className="hidden truncate text-[11px] font-bold sm:inline">پیگیری‌ها</span>
                      </div>
                      <div className="flex items-center justify-center gap-2 rounded-xl px-2 py-2.5 text-steel sm:justify-start">
                        <FileText className="h-4 w-4 shrink-0" />
                        <span className="hidden truncate text-[11px] font-bold sm:inline">گزارش‌ها</span>
                      </div>
                    </div>
                  </aside>

                  <div className="min-w-0 p-3 sm:p-5 md:p-6">
                    <div className="mb-4 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-extrabold text-foreground sm:text-base">نمای کلی سامانه</p>
                        <p className="mt-1 text-[10px] text-steel sm:text-xs">همه چیز در یک نمای منظم</p>
                      </div>
                      <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-hairline-soft bg-card text-steel">
                        <BellRing className="h-4 w-4" />
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3">
                      {[
                        { icon: Users, label: "مدیریت افراد" },
                        { icon: BookOpen, label: "امور آموزشی" },
                        { icon: ClipboardCheck, label: "پیگیری فعالیت‌ها" },
                      ].map((item) => (
                        <div key={item.label} className="min-w-0 rounded-2xl border border-hairline-soft bg-card p-3 sm:p-4">
                          <span className="mb-3 flex h-8 w-8 items-center justify-center rounded-xl bg-spring-tint text-spring-deep">
                            <item.icon className="h-4 w-4" />
                          </span>
                          <p className="truncate text-[10px] font-extrabold text-foreground sm:text-xs">{item.label}</p>
                          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-spring-tint">
                            <div className="h-full w-2/3 rounded-full bg-spring/70" />
                          </div>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3 grid gap-3 sm:mt-4 sm:grid-cols-[1.15fr_0.85fr]">
                      <div className="rounded-2xl border border-hairline-soft bg-card p-3 sm:p-4">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-extrabold text-foreground sm:text-xs">نمای روند فعالیت‌ها</span>
                          <span className="text-[10px] text-steel">نمایشی</span>
                        </div>
                        <div className="mt-5 flex h-20 items-end gap-1.5 sm:gap-2">
                          {[34, 58, 45, 76, 54, 88, 66, 96, 62, 82, 72, 100].map((height, index) => (
                            <span key={index} className="flex-1 rounded-t-md bg-spring/70" style={{ height: `${height}%` }} />
                          ))}
                        </div>
                        <div className="mt-3 flex justify-between text-[9px] text-steel"><span>ابتدا</span><span>اکنون</span></div>
                      </div>
                      <div className="rounded-2xl border border-hairline-soft bg-card p-3 sm:p-4">
                        <span className="text-[11px] font-extrabold text-foreground sm:text-xs">بخش‌های اصلی</span>
                        <div className="mt-3 flex flex-col gap-3">
                          {["مدیریت", "آموزش", "ارتباطات"].map((label, index) => (
                            <div key={label} className="flex items-center gap-2">
                              <span className={`h-2 w-2 rounded-full ${index === 0 ? "bg-spring" : "bg-sky-400"}`} />
                              <span className="flex-1 text-[10px] text-steel">{label}</span>
                              <Check className="h-3.5 w-3.5 text-spring" />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="relative mt-4 flex items-center justify-between gap-3 rounded-2xl border border-spring/15 bg-card/90 px-4 py-3 shadow-lg shadow-spring/5 backdrop-blur sm:absolute sm:-bottom-5 sm:start-[-1rem] sm:mt-0 sm:max-w-[18rem]">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-spring-tint text-spring-deep"><Lock className="h-4 w-4" /></span>
                  <div className="min-w-0"><p className="text-xs font-extrabold text-foreground">دسترسی متناسب با نقش</p><p className="mt-0.5 text-[10px] text-steel">نمایش بخش‌های مجاز هر کاربر</p></div>
                </div>
                <Check className="h-4 w-4 shrink-0 text-spring" />
              </div>
            </motion.div>
          </div>
        </section>

        {/* Feature overview — قابلیت‌ها در یک نمای ترکیبی */}
        <section id="features" data-bahar-features className="mx-auto w-full max-w-[82rem] px-4 py-14 md:px-6 md:py-20">
          <div className="grid items-start gap-8 lg:grid-cols-[0.72fr_1.28fr] lg:gap-14">
            <div className="max-w-md">
              <span className="inline-flex items-center gap-2 rounded-full border border-spring/15 bg-spring-tint px-3 py-1.5 text-[10px] font-black text-spring-deep">
                <Sparkles className="h-3.5 w-3.5" />
                امکانات بهار
              </span>
              <h2 className="mt-5 text-3xl font-black leading-[1.55] tracking-tight text-foreground md:text-4xl">
                ابزارهای مهم، <span className="text-spring-deep">در کنار هم</span>
              </h2>
              <p className="mt-4 text-sm leading-8 text-steel">
                راه‌های مختلف استفاده از بهار در یک فضای منظم کنار هم قرار گرفته‌اند؛ از دسترسی روزانه تا امنیت حساب و ابزارهای همراه.
              </p>
              <div className="mt-7 flex items-center gap-3 rounded-2xl border border-spring/15 bg-card p-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-spring text-white"><Lock className="h-5 w-5" /></span>
                <div className="min-w-0">
                  <b className="block text-xs font-extrabold text-foreground">تجربه‌ای هماهنگ</b>
                  <span className="mt-1 block text-[11px] leading-6 text-steel">رابط یکپارچه در همه مسیرهای دسترسی</span>
                </div>
              </div>
            </div>

            <div data-bahar-feature-grid className="grid gap-3 sm:grid-cols-2">
              {FEATURE_TILES.map((f, index) => (
                <article key={f.tKey} className={`group relative overflow-hidden rounded-[1.35rem] border border-hairline-soft bg-card p-5 transition-all duration-300 hover:-translate-y-1 hover:border-spring/25 hover:shadow-xl hover:shadow-spring/5 md:p-6 ${index === 0 ? "sm:col-span-2 sm:flex sm:items-start sm:gap-5" : ""}`}>
                  <span className="absolute -end-8 -top-8 h-24 w-24 rounded-full bg-spring/5 transition-transform duration-500 group-hover:scale-150" />
                  <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-spring-tint text-spring-deep">
                    <f.icon className="h-5 w-5" />
                  </span>
                  <div className={index === 0 ? "relative mt-4 min-w-0 sm:mt-0" : "relative mt-4 min-w-0"}>
                    <h3 className="text-base font-extrabold text-foreground">{t(f.tKey)}</h3>
                    <p className="mt-2 text-xs leading-7 text-steel">{t(f.dKey)}</p>
                  </div>
                  <span className="absolute bottom-0 inset-x-5 h-px bg-gradient-to-r from-transparent via-spring/20 to-transparent" />
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Photographic cards */}
        <section data-bahar-showcase className="max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-10 grid md:grid-cols-2 gap-6">
          {[
            {
              img: "/img/manager-desk.png",
              altKey: "site.show.manager.alt",
              kickerKey: "site.show.manager.kicker",
              titleKey: "site.show.manager.title",
              descKey: shadEnabled ? "site.show.manager.desc" : "site.show.manager.descNoShad",
              flip: false,
            },
            {
              img: "/img/parent-phone.png",
              altKey: "site.show.parent.alt",
              kickerKey: "site.show.parent.kicker",
              titleKey: "site.show.parent.title",
              descKey: "site.show.parent.desc",
              flip: true,
            },
          ].map((c) => (
            <div key={c.titleKey} className={`b-card overflow-hidden ${c.flip ? "md:flex-row-reverse" : ""} md:flex p-0`}>
              <div className="md:w-1/2">
                <Image
                  src={c.img}
                  alt={t(c.altKey)}
                  width={1152}
                  height={864}
                  className="w-full h-56 md:h-full object-cover"
                />
              </div>
              <div className="md:w-1/2 p-7 md:p-9 flex flex-col gap-3 justify-center">
                <span className="b-badge b-badge-spring self-start">{t(c.kickerKey)}</span>
                <h3 className="t-h2 font-medium">{t(c.titleKey)}</h3>
                <p className="t-body text-steel">{t(c.descKey)}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Role experiences — نقش‌ها با تأکید بر نقش راهبر */}
        <section id="roles" data-bahar-roles className="relative w-full overflow-hidden border-y border-hairline-soft bg-cloud px-4 py-14 md:px-6 md:py-20">
          <div aria-hidden="true" className="pointer-events-none absolute -top-48 start-1/2 h-[30rem] w-[30rem] -translate-x-1/2 rounded-full bg-spring/8 blur-3xl" />
          <div className="relative mx-auto max-w-[82rem]">
            <div className="mx-auto max-w-2xl text-center">
              <span className="inline-flex items-center gap-2 rounded-full border border-spring/15 bg-card px-3 py-1.5 text-[10px] font-black text-spring-deep">
                <Users className="h-3.5 w-3.5" />
                همراهی نقش‌های مختلف
              </span>
              <h2 className="mt-5 text-3xl font-black leading-[1.5] tracking-tight text-foreground md:text-4xl">{t("site.roles.heading")}</h2>
              <p className="mt-3 text-sm leading-8 text-steel">{t("site.roles.sub")}</p>
            </div>

            <div data-bahar-role-grid className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ROLES.map((r, index) => {
                const isLead = r.tone === "spring";
                const capabilities = shadEnabled ? r.capKeys : r.capKeys.filter((c) => c !== "site.role.manager.c4");
                return (
                  <article
                    key={r.tKey}
                    className={`group relative overflow-hidden rounded-[1.5rem] border p-5 transition-all duration-300 hover:-translate-y-1 hover:shadow-xl hover:shadow-spring/5 md:p-6 ${isLead
                      ? "border-spring/25 bg-spring text-white shadow-lg shadow-spring/15 lg:col-span-2"
                      : "border-hairline-soft bg-card"}`}
                  >
                    {isLead && <span aria-hidden="true" className="pointer-events-none absolute -end-16 -top-20 h-64 w-64 rounded-full border border-white/15 shadow-[0_0_0_2rem_rgba(255,255,255,0.025),0_0_0_4rem_rgba(255,255,255,0.02)]" />}
                    <div className="relative flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${isLead ? "bg-white/15 text-white" : "bg-spring-tint text-spring-deep"}`}>
                          <r.icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0">
                          <h3 className={`truncate text-base font-black ${isLead ? "text-white" : "text-foreground"}`}>{t(r.tKey)}</h3>
                          <span className={`mt-1 block text-[10px] font-bold ${isLead ? "text-white/75" : "text-steel"}`}>{isLead ? "مدیریت و راهبری" : "دسترسی متناسب با نقش"}</span>
                        </div>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-[9px] font-black ${isLead ? "bg-white/15 text-white" : "bg-spring-tint text-spring-deep"}`}>{faNumber(index + 1)}</span>
                    </div>
                    <ul className={`relative mt-5 grid gap-3 ${isLead ? "sm:grid-cols-2" : "grid-cols-1"}`}>
                      {capabilities.map((c) => (
                        <li key={c} className="flex items-start gap-2 text-[12px] leading-7">
                          <Check className={`mt-1 h-4 w-4 shrink-0 ${isLead ? "text-white" : "text-spring"}`} />
                          <span className={isLead ? "text-white/90" : "text-steel"}>{t(c)}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Modules — فهرست نامتقارن قابلیت‌ها */}
        <section data-bahar-modules className="mx-auto w-full max-w-[82rem] px-4 py-14 md:px-6 md:py-20">
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-2 rounded-full border border-spring/15 bg-spring-tint px-3 py-1.5 text-[10px] font-black text-spring-deep">
                <Grid3X3 className="h-3.5 w-3.5" />
                بخش‌های سامانه
              </span>
              <h2 className="mt-5 text-3xl font-black leading-[1.5] tracking-tight text-foreground md:text-4xl">{t("site.modules.heading")}</h2>
              <p className="mt-3 max-w-xl text-sm leading-8 text-steel">{t("site.modules.sub")}</p>
            </div>
            <span className="inline-flex w-fit items-center gap-2 rounded-xl border border-hairline-soft bg-card px-4 py-2.5 text-xs font-extrabold text-steel">
              <span className="h-2 w-2 rounded-full bg-spring" />
              {faNumber(modules.length)} بخش قابل دسترس
            </span>
          </div>

          <div data-bahar-module-grid className="mt-9 grid auto-rows-fr grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:gap-4">
            {modules.map((m, index) => (
              <article
                key={m.key}
                className={`group relative flex min-h-[10rem] flex-col overflow-hidden rounded-[1.25rem] border border-hairline-soft bg-card p-4 transition-all duration-300 hover:-translate-y-1 hover:border-spring/30 hover:shadow-xl hover:shadow-spring/5 sm:min-h-[11rem] sm:p-5 ${index === 0 ? "col-span-2 row-span-2 min-h-[15rem] justify-between bg-spring-tint/45 sm:min-h-[15rem]" : ""}`}
              >
                {index === 0 && <span aria-hidden="true" className="pointer-events-none absolute -end-12 -top-12 h-40 w-40 rounded-full border border-spring/15 shadow-[0_0_0_1.5rem_rgba(37,99,235,0.025),0_0_0_3rem_rgba(37,99,235,0.02)]" />}
                <span className={`relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${index === 0 ? "h-12 w-12 rounded-2xl bg-spring text-white" : "bg-spring-tint text-spring-deep"}`}>
                  <m.icon className={index === 0 ? "h-6 w-6" : "h-5 w-5"} />
                </span>
                <div className="relative mt-4 min-w-0">
                  <h3 className={`font-extrabold leading-relaxed ${index === 0 ? "text-lg text-foreground sm:text-xl" : "text-[13px] text-foreground"}`}>{t(m.tKey)}</h3>
                  <p className={`mt-1.5 leading-7 text-steel ${index === 0 ? "text-sm" : "text-[11px]"}`}>{t(m.dKey)}</p>
                </div>
                <span aria-hidden="true" className="absolute bottom-0 inset-x-4 h-px bg-gradient-to-r from-transparent via-spring/20 to-transparent" />
              </article>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" data-bahar-faq className="max-w-3xl mx-auto px-4 md:px-6 py-12 md:py-16">
          <h2 className="t-h1 font-medium text-center">{t("site.faq.heading")}</h2>
          <div className="flex flex-col gap-3 mt-8">
            {faqs.map((f) => (
              <Faq key={f.qKey} q={t(f.qKey)} a={lt(f.aKey) ?? f.a} />
            ))}
          </div>
        </section>

        {/* CTA */}
        <section data-bahar-cta className="max-w-6xl mx-auto px-4 md:px-6 pb-16 md:pb-24">
          <div className="b-card-tint p-8 md:p-14 text-center flex flex-col items-center gap-5">
            <Image src="/logo.svg" alt="بهار" width={56} height={56} />
            <h2 className="t-h1 font-medium">{t("site.cta.heading")}</h2>
            <p className="t-sub max-w-xl">
              {t("site.cta.sub")}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link href="/introduce" className="b-btn b-btn-spring b-btn-lg">
                {t("site.intro")}
              </Link>
              <Link href={isLoggedIn ? "/app" : "/login"} className="b-btn b-btn-soft b-btn-lg">
                {isLoggedIn ? t("site.panel") : t("site.account")}
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-hairline-soft bg-background mt-auto">
        <div className="max-w-6xl mx-auto px-4 md:px-6 py-10 md:py-12 grid sm:grid-cols-2 md:grid-cols-4 gap-8">
          <div className="flex flex-col gap-3">
            <div className="flex items-center gap-2">
              <Image src="/logo.svg" alt={t("site.footer.logoAlt")} width={28} height={28} />
              <span className="text-lg font-bold">بهار</span>
            </div>
            <p className="t-sm text-steel">
              {t("site.footer.about")}
            </p>
          </div>
          <div>
            <h4 className="font-bold text-sm mb-3">{t("site.footer.modules")}</h4>
            <ul className="flex flex-col gap-2 t-sm text-steel">
              <li>{t("site.mod.students.t")}</li>
              <li>{t("site.mod.grades.t")}</li>
              <li>{t("site.mod.monthly.t")}</li>
              <li>{t("site.mod.attendance.t")}</li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-sm mb-3">{t("site.footer.roles")}</h4>
            <ul className="flex flex-col gap-2 t-sm text-steel">
              <li>{t("site.role.admin.t")}</li>
              <li>{t("site.role.manager.t")}</li>
              <li>{t("site.footer.r3")}</li>
              <li>{t("site.footer.r4")}</li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-sm mb-3">{t("site.footer.links")}</h4>
            <ul className="flex flex-col gap-2 t-sm text-steel">
              <li><Link href="/introduce" className="hover:text-spring">{t("site.intro")}</Link></li>
              <li><Link href="/blog" className="hover:text-spring">{t("site.blogTitle")}</Link></li>
              <li><Link href="/login" className="hover:text-spring">{t("site.login")}</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-bold text-sm mb-3">{t("site.footer.platforms")}</h4>
            <ul className="flex flex-col gap-2 t-sm text-steel">
              <li className="flex items-center gap-1.5"><Globe className="w-3.5 h-3.5" /> {t("site.footer.p1")}</li>
              <li>
                <a href={platformLink(androidUrl)} {...(androidUrl ? { target: "_blank", rel: "noreferrer" } : {})} className="flex items-center gap-1.5 hover:text-spring transition-colors">
                  <Smartphone className="w-3.5 h-3.5" /> {t("site.hero.android")} {androidUrl && <Download className="w-3 h-3" />}
                </a>
              </li>
              <li>
                <a href={platformLink(windowsUrl)} {...(windowsUrl ? { target: "_blank", rel: "noreferrer" } : {})} className="flex items-center gap-1.5 hover:text-spring transition-colors">
                  <Monitor className="w-3.5 h-3.5" /> {t("site.hero.windows")} {windowsUrl && <Download className="w-3 h-3" />}
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-hairline-soft py-4 t-cap text-stone text-center">
          {t("site.footer.bottom")}
        </div>
      </footer>
    </div>
  );
}
