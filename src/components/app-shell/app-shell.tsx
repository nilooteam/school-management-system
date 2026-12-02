"use client";

import { useCallback, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";
import { toast } from "sonner";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowLeft, Search, Bell, LogOut, KeyRound, Sparkles,
  DoorOpen, PanelRightClose, PanelRightOpen, PanelLeftClose, PanelLeftOpen, Menu, X, Settings, Printer, ShieldAlert,
} from "lucide-react";
import { apiGet, apiPost } from "@/lib/client";
import { ROLE_LABELS } from "@/lib/roles";
import { faNumber, relativeTimeFa, formatDateFa } from "@/lib/persian";
import type { AvatarParams } from "@/lib/avatar";
import { NAV, NAV_GROUPS, navItemsFor, type NavItem } from "@/lib/nav";
import { applySchoolContext } from "@/lib/nav-visibility";
import { EmptyState } from "@/components/shared/bits";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { UserAvatar } from "@/components/shared/user-avatar";
import { OriginPop, springRubber } from "@/components/shared/motion";
import { LangProvider, useLang } from "@/lib/i18n";
import { ConfirmProvider } from "@/components/shared/pickers";
import { useCountry } from "@/lib/country/client";
import { AccessibilityProvider, SkipLink } from "@/lib/accessibility";

export type ShellUser = {
  id: string;
  nationalId: string;
  role: string;
  permissions: string[];
  firstName: string;
  lastName: string;
  mustChangePassword: boolean;
  schoolName: string | null;
  actingSchoolId: string | null;
  profileImageType: "upload" | "avatar" | null;
  photoUrl: string | null;
  avatar: AvatarParams | null;
  /** راند ۱۸: ماژول‌های مدرسهٔ مؤثر — شاد/سرایدار قابل خاموش‌کردن برای هر مدرسه */
  schoolModules: { shadEnabled: boolean; custodianEnabled: boolean } | null;
};

/* ─── بافت کاربر پوسته — لانچر موبایلِ داشبورد هم به نقش/دسترسی/نشان‌ها دسترسی دارد ─── */
type ShellBadges = { unread: number; approvals: number; tickets: number };
const ShellUserContext = createContext<{ user: ShellUser; badges: ShellBadges } | null>(null);

/** دسترسی لانچر داشبورد (app-screen موبایل) به کاربر پوسته — نقش/دسترسی‌ها/نشان‌ها */
export function useShellUser(): { user: ShellUser; badges: ShellBadges } {
  const v = useContext(ShellUserContext);
  if (!v) throw new Error("useShellUser باید داخل AppShell استفاده شود");
  return v;
}

type SearchResults = Array<{ type: string; title: string; subtitle: string | null; href: string }>;
type NotifItem = { id: string; category: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string };

export function AppShell({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  // زبان رابط کاربری در تمام بخش‌ها ثابت و فارسی است.
  // + ConfirmProvider: دیالوگ‌های تأیید/هشدار کاستوم (بدون alert/confirm مرورگر)
  return (
    <LangProvider>
      <ConfirmProvider>
        <AccessibilityProvider><AppShellInner user={user}>{children}</AppShellInner></AccessibilityProvider>
      </ConfirmProvider>
    </LangProvider>
  );
}

/** تشخیص دسکتاپ برای رندر تک‌نسخه‌ای مرکز اعلان‌ها (جلوگیری از دو بار fetch) */
function useIsDesktop(): boolean {
  const [is, setIs] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const on = () => setIs(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return is;
}

function AppShellInner({ user, children }: { user: ShellUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLang();
  const isRtl = true;
  const [unread, setUnread] = useState(0);
  const [mobileUnread, setMobileUnread] = useState(0);
  const [approvals, setApprovals] = useState(0);
  const [tickets, setTickets] = useState(0);
  const [exiting, setExiting] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [brand, setBrand] = useState<{ logoUrl: string; logotypeUrl: string }>({ logoUrl: "", logotypeUrl: "" });

  const notifBtnRef = useRef<HTMLButtonElement>(null);
  const isDesktop = useIsDesktop();
  const { country } = useCountry();

  const inSchoolPanel = !!user.actingSchoolId;
  const isManagerish = user.role === "MANAGER" || (inSchoolPanel && ["SUPER_ADMIN", "ADMIN"].includes(user.role));

  /* راند ۱۸: شاد کاملاً اختیاری — فقط وقتی دیده می‌شود که هم
     بستهٔ کشور فعال ماژولش را روشن کرده باشد (ایران) و هم مدرسهٔ مؤثر */
  const shadVisible = country.modules.shad !== false && (user.schoolModules?.shadEnabled !== false);
  /* راند ۱۸: نقش سرایدار در این مدرسه غیرفعال شده است؟ */
  const custodianDisabled = user.role === "CUSTODIAN" && user.schoolModules?.custodianEnabled === false;

  // بارگذاری وضعیت جمع‌شده سایدبار
  useEffect(() => {
    const saved = localStorage.getItem("bahar-sidebar-collapsed");
    if (saved === "1") setCollapsed(true);
  }, []);
  // هویت بصری سرویس (لوگو/لوگوتایپ سفارشی سوپرادمین)
  useEffect(() => {
    let alive = true;
    apiGet<{ logoUrl: string; logotypeUrl: string; siteTitle: string }>("/api/public/branding")
      .then((d) => { if (alive && d) setBrand({ logoUrl: d.logoUrl || "", logotypeUrl: d.logotypeUrl || "" }); })
      .catch(() => {});
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    localStorage.setItem("bahar-sidebar-collapsed", collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    let alive = true;
    const load = () => {
      apiGet<{ threads: Array<{ unread: number }> }>("/api/messages/threads")
        .then((d) => {
          if (alive) setUnread(d.threads.reduce((s, t) => s + t.unread, 0));
        })
        .catch(() => {});
      if (isManagerish) {
        apiGet<{ requests: unknown[] }>("/api/profile-requests?scope=inbox")
          .then((d) => {
            if (alive) setApprovals(d.requests.length);
          })
          .catch(() => {});
      }
      if (user.role === "SUPER_ADMIN" || user.role === "ADMIN") {
        apiGet<{ tickets: Array<{ status: string }> }>("/api/tickets?scope=all")
          .then((d) => {
            if (alive) setTickets(d.tickets.filter((t) => t.status === "OPEN").length);
          })
          .catch(() => {});
      }
    };
    load();
    const id = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [pathname, isManagerish, user.role]);

  /* بستر مدرسه: پنل فعال یا نام مدرسهٔ کاربر. بدون آن، تب‌های
     مدرسه‌ای اصلاً نمایش داده نمی‌شوند (دستور کاربر، آبان ۱۴۰۴). */
  const hasSchool = !!(user.actingSchoolId || user.schoolName);

  const items = useMemo(
    () =>
      applySchoolContext(
        navItemsFor(user.role, user.permissions, inSchoolPanel).filter(
          (n) => n.href !== "/app/shad" || shadVisible
        ),
        hasSchool
      ),
    [user.role, user.permissions, inSchoolPanel, shadVisible, hasSchool]
  );

  /* RoleGate: دسترسی مستقیم با آدرس هم از همین فهرست فیلترشده می‌گذرد.
     تطابق با «/» تا /app/classes با /app/class-visits اشتباه نشود.
     صفحه‌ای که اصلاً در ناوبری نیست، مسدود نمی‌شود. */
  const currentNavItem = NAV.find((n) =>
    n.href === "/app" ? pathname === "/app" : pathname === n.href || pathname.startsWith(`${n.href}/`)
  );
  const accessDenied =
    !!currentNavItem && !items.some((n) => n.href === currentNavItem.href);

  /* گروه‌بندی ناوبری — سایدبار دسکتاپ و منوی همبرگری موبایل از همین منبع تغذیه می‌شوند */
  const groupedItems = useMemo(
    () =>
      NAV_GROUPS.map((g) => ({ ...g, items: items.filter((n) => n.group === g.key) })).filter(
        (g) => g.items.length > 0
      ),
    [items]
  );

  // با هر جابه‌جایی بین صفحه‌ها، منوی موبایل بسته می‌شود
  useEffect(() => {
    setMobileNavOpen(false);
  }, [pathname]);

  // وقتی منوی موبایل باز است، اسکرول بدنه قفل می‌شود
  useEffect(() => {
    if (!mobileNavOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileNavOpen]);

  // عنوان بخش جاری — هدر موبایل صفحات داخلی (به‌جای منوی همبرگری حذف‌شده)
  const activeSection = useMemo(
    () => NAV.find((n) => (n.href === "/app" ? pathname === "/app" : pathname.startsWith(n.href))),
    [pathname]
  );

  /* ⌘K / Ctrl+K برای جستجوی سراسری */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  async function logout() {
    await apiPost("/api/auth/logout").catch(() => {});
    toast.success(t("shell.signedOut"));
    router.replace("/login");
  }

  async function exitSchoolPanel() {
    setExiting(true);
    try {
      await apiPost(`/api/schools/${user.actingSchoolId}/enter`, { exit: true });
      toast.success(t("shell.schoolPanel.exited"));
      setMobileNavOpen(false);
      router.replace("/app/schools");
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("common.errorShort"));
    } finally {
      setExiting(false);
    }
  }

  const badges = { unread, approvals, tickets };
  const avatarUser = {
    id: user.id, firstName: user.firstName, lastName: user.lastName,
    profileImageType: user.profileImageType, photoUrl: user.photoUrl, avatar: user.avatar,
  };

  const SidebarContent = (
    <div className="flex h-full flex-col bg-card">
      <div className="shrink-0 border-b border-hairline-soft px-4 py-5">
        <Link href="/app" className={`flex min-w-0 items-center gap-3 ${collapsed ? "justify-center" : ""}`}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-spring text-white shadow-lg shadow-spring/20">
            <Image src={brand.logoUrl || "/logo.svg"} alt="بهار" width={27} height={27} className="h-7 w-7 object-contain" />
          </span>
          {!collapsed && (
            <span className="flex min-w-0 flex-1 flex-col">
              {brand.logotypeUrl ? (
                <Image src={brand.logotypeUrl} alt="بهار" width={92} height={27} className="h-7 w-auto object-contain object-right" />
              ) : (
                <span className="text-xl font-black tracking-tight text-foreground" style={{ fontFamily: "var(--font-heading)" }}>بهار</span>
              )}
              <span className="mt-1 truncate text-[11px] font-semibold text-steel">{user.schoolName ?? "فضای کاری بهار"}</span>
            </span>
          )}
        </Link>
      </div>

      {!collapsed && (
        <div className="mx-3 mt-4 flex items-center gap-2 rounded-2xl border border-spring/15 bg-spring-tint/60 px-3 py-2.5">
          <span className="h-2 w-2 shrink-0 rounded-full bg-spring" />
          <span className="truncate text-[11px] font-extrabold text-spring-deep">محیط کاری فعال</span>
          <span className="ms-auto text-[10px] font-bold text-spring-deep/70">بهار</span>
        </div>
      )}

      <ScrollFade className={`flex flex-col gap-5 py-4 ${collapsed ? "px-2" : "px-3"}`} watch={[collapsed, items.length, pathname]}>
        <nav aria-label="بخش‌های سامانه" className="flex flex-col gap-5">
          {groupedItems.map((g) => (
            <section key={g.key} className="flex flex-col gap-1">
              {!collapsed && (
                <div className="mb-1 flex items-center gap-2 px-3">
                  <g.icon className="h-3.5 w-3.5 text-spring" />
                  <span className="text-[10px] font-black tracking-wide text-steel">{g.tKey ? t(g.tKey) : g.label}</span>
                  <span className="ms-auto text-[10px] font-semibold text-stone">{faNumber(g.items.length)}</span>
                </div>
              )}
              <div className="flex flex-col gap-1">
                {g.items.map((n) => {
                  const active = n.href === "/app" ? pathname === "/app" : pathname.startsWith(n.href);
                  const badge = n.badgeKey ? badges[n.badgeKey] : 0;
                  return (
                    <Link
                      key={n.href}
                      href={n.href}
                      title={collapsed ? (n.tKey ? t(n.tKey) : n.label) : undefined}
                      aria-current={active ? "page" : undefined}
                      className={`group relative flex min-h-11 items-center gap-3 rounded-xl px-3 text-[13px] font-bold transition-all duration-200 ${collapsed ? "justify-center px-0" : ""} ${active
                        ? "bg-spring text-white shadow-md shadow-spring/20"
                        : "text-ink hover:bg-spring-tint hover:text-spring-deep"}`}
                    >
                      <n.icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-white" : "text-steel group-hover:text-spring-deep"}`} />
                      {!collapsed && <span className="min-w-0 flex-1 truncate text-start">{n.tKey ? t(n.tKey) : n.label}</span>}
                      {badge > 0 && !collapsed && (
                        <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-[10px] font-black ${active ? "bg-white/20 text-white" : "bg-destructive/10 text-destructive"}`}>{faNumber(badge)}</span>
                      )}
                      {badge > 0 && collapsed && <span className="absolute end-1 top-1 h-2 w-2 rounded-full bg-destructive" />}
                    </Link>
                  );
                })}
              </div>
            </section>
          ))}
        </nav>
      </ScrollFade>

      <div className="shrink-0 border-t border-hairline-soft p-3">
        {inSchoolPanel && (
          <button
            onClick={exitSchoolPanel}
            disabled={exiting}
            className={`mb-3 flex min-h-10 w-full items-center gap-2 rounded-xl bg-spring-tint px-3 text-xs font-extrabold text-spring-deep transition-colors hover:bg-spring/15 ${collapsed ? "justify-center px-0" : ""}`}
            title={t("shell.exitSchoolPanel")}
            aria-label={t("shell.exitSchoolPanel")}
          >
            <DoorOpen className="h-4 w-4 shrink-0" />
            {!collapsed && <><span className="truncate">{t("shell.exitSchoolPanel")}</span><ArrowLeft className="ms-auto h-3.5 w-3.5 shrink-0 flip-rtl" /></>}
          </button>
        )}

        <div className={`rounded-2xl border border-hairline-soft bg-background p-3 ${collapsed ? "flex flex-col items-center gap-3" : ""}`}>
          <div className={`flex min-w-0 items-center gap-3 ${collapsed ? "justify-center" : ""}`}>
            <UserAvatar user={avatarUser} size={collapsed ? 38 : 42} />
            {!collapsed && (
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-[13px] font-extrabold text-foreground">{user.firstName} {user.lastName}</span>
                <span className="mt-0.5 truncate text-[10px] font-semibold text-steel">{ROLE_LABELS[user.role] ?? user.role}</span>
              </span>
            )}
          </div>
          <div className={`flex items-center gap-1 ${collapsed ? "flex-col" : "mt-3 border-t border-hairline-soft pt-2"}`}>
            <ThemeToggle />
            <button
              onClick={logout}
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-steel transition-colors hover:bg-destructive/10 hover:text-destructive ${collapsed ? "" : "ms-auto"}`}
              title={t("shell.logout")}
              aria-label={t("shell.logoutShort")}
            >
              <LogOut className="h-4 w-4 flip-rtl" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );


  return (
    <ShellUserContext.Provider value={{ user, badges }}>
    <div data-bahar-shell className="min-h-screen bg-background flex flex-col">
      <SkipLink />
      {/* هدر موبایل — بدون همبرگر؛ ناوبری موبایل = لانچر app-screen داخل داشبورد */}
      <header className="lg:hidden sticky top-0 z-40 flex h-[4.25rem] items-center justify-between gap-2 border-b border-hairline-soft bg-background/95 px-3 shadow-[0_8px_28px_-25px_rgba(37,99,235,0.55)] backdrop-blur-xl no-print">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            onClick={() => setMobileNavOpen(true)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-spring/15 bg-spring-tint text-spring-deep transition-colors hover:bg-spring/15"
            aria-label={t("shell.sectionsMenu")}
            title={t("shell.sectionsMenu")}
          >
            <Menu className="w-5 h-5" />
          </button>
          {pathname === "/app" ? (
            <Link href="/app" className="flex items-center gap-2 min-w-0">
              <Image src={brand.logoUrl || "/logo.svg"} alt="بهار" width={28} height={28} className="shrink-0" />
              {brand.logotypeUrl ? (
                <Image src={brand.logotypeUrl} alt="بهار" width={88} height={28} className="h-6 w-auto object-contain" />
              ) : (
                <span className="font-bold text-lg truncate min-w-0" style={{ fontFamily: "var(--font-heading)" }}>بهار</span>
              )}
            </Link>
          ) : (
            <>
              <Link
                href="/app"
                className="w-10 h-10 rounded-full flex items-center justify-center text-steel hover:text-spring hover:bg-spring-tint transition-colors shrink-0"
                aria-label={t("shell.backToDashboard")}
                title={t("shell.backToDashboard")}
              >
                <ArrowLeft className="w-5 h-5 flip-rtl" />
              </Link>
              <span className="min-w-0 truncate text-[13px] font-extrabold text-foreground" style={{ fontFamily: "var(--font-heading)" }}>
                {activeSection ? (activeSection.tKey ? t(activeSection.tKey) : activeSection.label) : "بهار"}
              </span>
            </>
          )}
          {/* راند ۱۸: چیپ «پنل مدرسه» در هدر موبایل — سوپرادمین/ادمین داخل پنل مدرسه، با خروج فوری */}
          {inSchoolPanel && (
            <button
              onClick={exitSchoolPanel}
              disabled={exiting}
              className="flex items-center gap-1 rounded-full bg-spring-tint text-spring-deep text-[12px] font-bold px-2 h-7 max-w-36 shrink-0 ms-1"
              title={`${t("shell.exitSchoolPanel")} ${user.schoolName ?? ""}`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-spring animate-pulse shrink-0" />
              <span className="truncate">{user.schoolName}</span>
              <span className="shrink-0">{t("shell.logoutShort")}</span>
              <DoorOpen className="w-3 h-3 shrink-0" />
            </button>
          )}
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            onClick={() => window.print()}
            className="w-10 h-10 rounded-full flex items-center justify-center text-steel hover:bg-spring-tint transition-colors"
            aria-label={t("shell.printPage")}
            title={t("shell.printShort")}
          >
            <Printer className="w-5 h-5" />
          </button>
          <button
            onClick={() => setSearchOpen(true)}
            className="w-10 h-10 rounded-full flex items-center justify-center text-steel hover:bg-spring-tint transition-colors"
            aria-label={t("shell.search")}
          >
            <Search className="w-5 h-5" />
          </button>
          {items.some((n) => n.href === "/app/settings") && (
            <Link
              href="/app/settings"
              className="w-10 h-10 rounded-full flex items-center justify-center text-steel hover:bg-spring-tint transition-colors"
              aria-label={t("shell.systemSettings")}
              title={t("shell.systemSettings")}
            >
              <Settings className="w-5 h-5" />
            </Link>
          )}
          <ThemeToggle />
          <span className="relative">
            {!isDesktop && (
              <NotificationCenter
                buttonRef={notifBtnRef}
                open={notifOpen}
                setOpen={setNotifOpen}
                onCount={setMobileUnread}
              />
            )}
            {mobileUnread > 0 && (
              <span className="absolute -top-0.5 -end-0.5 min-w-[16px] h-4 px-1 rounded-full bg-blossom text-white text-[12px] font-bold flex items-center justify-center" aria-label={`${mobileUnread} ${t("shell.notif.unreadAria")}`}>
                {mobileUnread > 9 ? "۹+" : faNumber(mobileUnread)}
              </span>
            )}
          </span>
        </div>
      </header>

      {/* بنر تغییر رمز */}
      {custodianDisabled && (
        <div className="b-promo !bg-warning/10 !text-warning-deep no-print">
          <DoorOpen className="w-4 h-4 shrink-0" />
          <span className="truncate">{t("shell.banner.custodianDisabled")}</span>
        </div>
      )}
      {user.mustChangePassword && (
        <div className="b-promo b-promo-spring no-print">
          <KeyRound className="w-4 h-4 shrink-0" />
          <span className="truncate">{t("shell.banner.changePassword")}</span>
          <Link href="/app/profile?change=1" className="underline underline-offset-4 shrink-0 font-bold">
            {t("auth.changePassword.submit")}
          </Link>
        </div>
      )}

      <div className="flex-1 flex">
        {/* سایدبار دسکتاپ — جمع‌شونده با افکت rubber band */}
        <motion.aside
          className="hidden lg:block shrink-0 border-e border-hairline-soft bg-card sticky top-0 h-screen overflow-hidden shadow-[8px_0_36px_-32px_rgba(15,23,42,0.35)] no-print"
          animate={{ width: collapsed ? 82 : 286 }}
          transition={{ type: "spring", stiffness: 480, damping: 30, mass: 0.9 }}
          initial={false}
        >
          <div className="relative h-full" style={{ minWidth: collapsed ? 82 : 286 }}>
            {SidebarContent}
            {/* دکمه جمع‌کردن سایدبار — کنار لبه */}
            <button
              onClick={() => setCollapsed((v) => !v)}
              className="absolute -end-3 top-20 z-10 w-6 h-6 rounded-full bg-card border border-hairline-soft shadow-sm flex items-center justify-center text-steel hover:text-spring hover:border-spring transition-colors"
              title={collapsed ? t("shell.sidebar.expand") : t("shell.sidebar.collapse")}
              aria-label={collapsed ? t("shell.sidebar.expand") : t("shell.sidebar.collapse")}
            >
              {collapsed ? (isRtl ? <PanelRightOpen className="w-3.5 h-3.5" /> : <PanelLeftOpen className="w-3.5 h-3.5" />) : (isRtl ? <PanelRightClose className="w-3.5 h-3.5" /> : <PanelLeftClose className="w-3.5 h-3.5" />)}
            </button>
          </div>
        </motion.aside>

        {/* محتوا — ستون عمودی: هدر دسکتاپ + صفحه */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* هدر فضای کاری دسکتاپ */}
          <header className="hidden lg:flex sticky top-0 z-40 min-h-[4.5rem] shrink-0 items-center justify-between gap-6 border-b border-hairline-soft bg-background/95 px-7 backdrop-blur-xl no-print">
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-[10px] font-extrabold tracking-wide text-steel">{user.schoolName ?? "فضای کاری بهار"}</span>
              <h1 className="truncate text-base font-black text-foreground">
                {pathname === "/app" ? "داشبورد" : activeSection ? (activeSection.tKey ? t(activeSection.tKey) : activeSection.label) : "فضای کاری"}
              </h1>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {inSchoolPanel && (
                <button
                  onClick={exitSchoolPanel}
                  disabled={exiting}
                  className="me-2 inline-flex min-h-9 max-w-64 items-center gap-2 rounded-xl border border-spring/20 bg-spring-tint px-3 text-[11px] font-extrabold text-spring-deep transition-colors hover:bg-spring/15"
                  title={t("shell.exitSchoolPanel")}
                >
                  <DoorOpen className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t("shell.panel")} {user.schoolName}</span>
                  <span className="shrink-0 opacity-70">{t("shell.logoutShort")}</span>
                </button>
              )}

              <button
                onClick={() => setSearchOpen(true)}
                className="inline-flex h-10 items-center gap-2 rounded-xl border border-hairline-soft bg-card px-3.5 text-[12px] font-semibold text-steel transition-colors hover:border-spring/30 hover:bg-spring-tint hover:text-spring-deep"
              >
                <Search className="h-4 w-4" />
                <span className="hidden xl:inline">{t("shell.search.everywhere")}</span>
                <kbd className="rounded-md border border-hairline bg-cloud px-1.5 py-0.5 font-mono text-[10px]">⌘K</kbd>
              </button>
              <button
                onClick={() => window.print()}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-hairline-soft bg-card text-steel transition-colors hover:bg-spring-tint hover:text-spring-deep"
                title={t("shell.printPage")}
                aria-label={t("shell.printShort")}
              >
                <Printer className="h-4 w-4" />
              </button>
              {isDesktop && (
                <NotificationCenter
                  buttonRef={notifBtnRef}
                  open={notifOpen}
                  setOpen={setNotifOpen}
                  onCount={setMobileUnread}
                />
              )}
              <div className="ms-1 flex items-center gap-2 border-s border-hairline-soft ps-4">
                <UserAvatar user={avatarUser} size={34} />
                <div className="hidden min-w-0 flex-col xl:flex">
                  <span className="max-w-32 truncate text-[11px] font-extrabold text-foreground">{user.firstName} {user.lastName}</span>
                  <span className="max-w-32 truncate text-[10px] text-steel">{ROLE_LABELS[user.role] ?? user.role}</span>
                </div>
              </div>
            </div>
          </header>
          <main id="main-content" tabIndex={-1} className="flex-1 min-w-0 px-4 md:px-8 py-6 md:py-8 pb-10 lg:pb-8 w-full">
            <div className="max-w-6xl mx-auto b-page-in" key={pathname}>
              {/* سربرگ رسمی چاپ — فقط روی کاغذ/PDF دیده می‌شود */}
              <div className="print-only b-print-head" aria-hidden>
                <div>
                  <div className="ph-school">{user.schoolName ?? "سامانه مدیریت مدرسه بهار"}</div>
                  <div className="ph-title">
                    {pathname === "/app" ? "داشبورد" : activeSection ? (activeSection.tKey ? t(activeSection.tKey) : activeSection.label) : "گزارش"}
                    {" · "}{user.firstName} {user.lastName}
                  </div>
                </div>
                <div className="ph-date">تاریخ چاپ: {formatDateFa(new Date())}</div>
              </div>
              {accessDenied ? (
                <EmptyState
                  icon={ShieldAlert}
                  title="به این بخش دسترسی ندارید."
                  desc={
                    hasSchool
                      ? "نقش یا دسترسی شما برای دیدن این بخش کافی نیست."
                      : "این بخش به یک مدرسه مربوط است؛ برای دیدن آن باید وارد پنل یک مدرسه شوید."
                  }
                  action={
                    <Link
                      href={hasSchool ? "/app" : "/app/schools"}
                      className="b-btn b-btn-spring"
                    >
                      {hasSchool ? "بازگشت به داشبورد" : "رفتن به فهرست مدارس"}
                    </Link>
                  }
                />
              ) : (
                children
              )}
              <div className="print-only b-print-foot" aria-hidden>
                این گزارش به‌صورت خودکار از سامانه مدیریت مدرسه بهار تولید شده است · bahar
              </div>
            </div>
          </main>
        </div>
      </div>

      {/* منوی موبایل — ناوبری نقش‌محور */}
      <AnimatePresence>
        {mobileNavOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-50 bg-ink/45 backdrop-blur-sm lg:hidden"
              onClick={() => setMobileNavOpen(false)}
              aria-hidden
            />
            <motion.div
              initial={{ x: isRtl ? "106%" : "-106%" }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? "106%" : "-106%" }}
              transition={springRubber}
              className="fixed inset-y-0 start-0 z-50 flex w-[88vw] max-w-[370px] flex-col overflow-hidden border-e border-hairline-soft bg-background shadow-2xl lg:hidden"
              role="dialog"
              aria-modal="true"
              aria-label={t("shell.mobileMenu")}
            >
              <div className="relative shrink-0 overflow-hidden border-b border-spring/15 bg-card px-4 pb-5 pt-5">
                <div aria-hidden="true" className="pointer-events-none absolute -end-16 -top-20 h-48 w-48 rounded-full bg-spring/10 blur-3xl" />
                <div className="relative flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-spring text-white shadow-lg shadow-spring/20">
                    <Image src={brand.logoUrl || "/logo.svg"} alt="بهار" width={27} height={27} className="h-7 w-7 object-contain" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-lg font-black text-foreground">بهار</b>
                    <span className="mt-0.5 block truncate text-[10px] font-semibold text-steel">{user.schoolName ?? "فضای کاری سامانه"}</span>
                  </div>
                  <button
                    onClick={() => setMobileNavOpen(false)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-hairline-soft bg-background text-steel transition-colors hover:bg-spring-tint hover:text-spring-deep"
                    aria-label={t("shell.closeMenu")}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="mt-5 flex items-center gap-3 rounded-2xl border border-spring/15 bg-spring-tint/50 p-3">
                  <UserAvatar user={avatarUser} size={42} />
                  <div className="min-w-0 flex-1">
                    <b className="block truncate text-xs font-extrabold text-foreground">{user.firstName} {user.lastName}</b>
                    <span className="mt-0.5 block truncate text-[10px] font-semibold text-steel">{ROLE_LABELS[user.role] ?? user.role}</span>
                  </div>
                  <span className="rounded-full bg-spring px-2.5 py-1 text-[9px] font-extrabold text-white">فعال</span>
                </div>

                {inSchoolPanel && (
                  <button
                    onClick={exitSchoolPanel}
                    disabled={exiting}
                    className="mt-3 flex min-h-10 w-full items-center gap-2 rounded-xl border border-spring/20 bg-background px-3 text-xs font-extrabold text-spring-deep transition-colors hover:bg-spring-tint"
                    title={t("shell.exitSchoolPanel")}
                  >
                    <DoorOpen className="h-4 w-4 shrink-0" />
                    <span>{t("shell.exitSchoolPanel")}</span>
                    <ArrowLeft className="ms-auto h-3.5 w-3.5 flip-rtl" />
                  </button>
                )}
              </div>

              <div className="flex-1 overflow-y-auto px-3 py-4">
                <nav aria-label={t("shell.sectionsMenu")} className="flex flex-col gap-5">
                  {groupedItems.map((g) => (
                    <section key={g.key} className="flex flex-col gap-1">
                      <div className="mb-1 flex items-center gap-2 px-2">
                        <g.icon className="h-3.5 w-3.5 text-spring" />
                        <span className="text-[10px] font-black tracking-wide text-steel">{g.tKey ? t(g.tKey) : g.label}</span>
                        <span className="ms-auto text-[10px] font-semibold text-stone">{faNumber(g.items.length)}</span>
                      </div>
                      {g.items.map((n) => {
                        const active = n.href === "/app" ? pathname === "/app" : pathname.startsWith(n.href);
                        const badge = n.badgeKey ? badges[n.badgeKey] : 0;
                        return (
                          <Link
                            key={n.href}
                            href={n.href}
                            onClick={() => setMobileNavOpen(false)}
                            aria-current={active ? "page" : undefined}
                            className={`group flex min-h-11 items-center gap-3 rounded-xl px-3 text-[13px] font-bold transition-all ${active
                              ? "bg-spring text-white shadow-md shadow-spring/15"
                              : "text-ink hover:bg-spring-tint hover:text-spring-deep"}`}
                          >
                            <n.icon className={`h-[18px] w-[18px] shrink-0 ${active ? "text-white" : "text-steel group-hover:text-spring-deep"}`} />
                            <span className="min-w-0 flex-1 truncate">{n.tKey ? t(n.tKey) : n.label}</span>
                            {badge > 0 && <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-[10px] font-black ${active ? "bg-white/20 text-white" : "bg-destructive/10 text-destructive"}`}>{faNumber(badge)}</span>}
                          </Link>
                        );
                      })}
                    </section>
                  ))}
                </nav>
              </div>

              <div className="shrink-0 border-t border-hairline-soft bg-card p-3">
                <div className="flex items-center gap-2">
                  <div className="flex flex-1 items-center gap-2 rounded-xl border border-hairline-soft bg-background px-2 py-1">
                    <ThemeToggle />
                    <span className="text-[10px] font-semibold text-steel">نمایش</span>
                  </div>
                  <button
                    onClick={logout}
                    className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-destructive/15 bg-destructive/5 text-xs font-extrabold text-destructive transition-colors hover:bg-destructive/10"
                    title={t("shell.logout")}
                    aria-label={t("shell.logoutShort")}
                  >
                    <LogOut className="h-4 w-4 flip-rtl" />
                    {t("shell.logout")}
                  </button>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* جستجوی سراسری (⌘K) */}
      <UniversalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
    </div>
    </ShellUserContext.Provider>
  );
}

/* ============================================================
   ScrollFade — قاب اسکرول با محوشدگی تدریجی بالا/پایین (سایدبار)
   گرادیان‌ها فقط وقتی ظاهر می‌شوند که محتوا در آن سمت ادامه دارد.
   ============================================================ */
function ScrollFade({
  className = "",
  children,
  watch = [],
}: {
  className?: string;
  children: React.ReactNode;
  watch?: React.DependencyList;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [fadeTop, setFadeTop] = useState(false);
  const [fadeBottom, setFadeBottom] = useState(false);

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setFadeTop(el.scrollTop > 10);
    setFadeBottom(el.scrollTop + el.clientHeight < el.scrollHeight - 10);
  }, []);

  useEffect(() => {
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
    // پس از تغییر چیدمان (جمع‌شدن سایدبار / تغییر فهرست) دوباره بسنج
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [update, ...watch]);

  return (
    <div className="relative flex-1 min-h-0">
      <div ref={ref} onScroll={update} className={`h-full overflow-y-auto b-scroll ${className}`}>
        {children}
      </div>
      <div
        aria-hidden
        className={`pointer-events-none absolute top-0 inset-x-0 h-7 transition-opacity duration-300 ${fadeTop ? "opacity-100" : "opacity-0"}`}
        style={{ backgroundImage: "linear-gradient(to bottom, var(--background), transparent)" }}
      />
      <div
        aria-hidden
        className={`pointer-events-none absolute bottom-0 inset-x-0 h-7 transition-opacity duration-300 ${fadeBottom ? "opacity-100" : "opacity-0"}`}
        style={{ backgroundImage: "linear-gradient(to top, var(--background), transparent)" }}
      />
    </div>
  );
}

/* ============================================================
   مرکز اعلان‌ها — دسته‌بندی بر اساس اهمیت
   ============================================================ */
function NotificationCenter({
  buttonRef,
  open,
  setOpen,
  onCount,
}: {
  buttonRef: React.RefObject<HTMLButtonElement | null>;
  open: boolean;
  setOpen: (v: boolean) => void;
  onCount: (n: number) => void;
}) {
  const { t } = useLang();
  const [items, setItems] = useState<NotifItem[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({ URGENT: 0, IMPORTANT: 0, INFO: 0, SUCCESS: 0 });
  const [filter, setFilter] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await apiGet<{ notifications: NotifItem[]; counts: Record<string, number>; unreadTotal: number }>(
        `/api/notifications${filter ? `?category=${filter}` : ""}`
      );
      setItems(d.notifications);
      setCounts(d.counts);
      onCount(d.unreadTotal);
    } catch { /* خالی */ } finally {
      setLoading(false);
    }
  }, [filter, onCount]);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  // periodic refresh
  useEffect(() => {
    const id = setInterval(() => { load(); }, 60000);
    return () => clearInterval(id);
  }, [load]);

  const total = Object.values(counts).reduce((s, n) => s + n, 0);
  const CATS: Array<{ key: string; label: string; dot: string }> = [
    { key: "URGENT", label: t("shell.notif.cat.urgent"), dot: "bg-destructive" },
    { key: "IMPORTANT", label: t("shell.notif.cat.important"), dot: "bg-warning" },
    { key: "INFO", label: t("shell.notif.cat.info"), dot: "bg-info" },
    { key: "SUCCESS", label: t("shell.notif.cat.success"), dot: "bg-success" },
  ];

  return (
    <>
      <button
        ref={buttonRef}
        onClick={() => setOpen(!open)}
        className="relative w-10 h-10 rounded-full flex items-center justify-center text-steel hover:text-spring hover:bg-spring-tint transition-colors"
        aria-label={t("shell.notifications")}
      >
        <Bell className="w-5 h-5" />
        {total > 0 && (
          <motion.span
            initial={{ scale: 0 }}
            animate={{ scale: 1 }}
            transition={springRubber}
            className="absolute top-1 start-1 min-w-[16px] h-4 px-1 rounded-full bg-destructive text-destructive-foreground text-[12px] font-bold flex items-center justify-center"
          >
            {faNumber(total)}
          </motion.span>
        )}
      </button>
      <OriginPop
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={buttonRef}
        align="end"
        width={340}
        className="!rounded-[28px] p-0 overflow-hidden"
      >
        <div className="flex items-center justify-between px-4 h-14 border-b border-hairline-soft">
          <span className="font-bold text-[16px]" style={{ fontFamily: "var(--font-heading)" }}>{t("shell.notifications")}</span>
          <button
            onClick={async () => {
              await apiPost("/api/notifications", { all: true }).catch(() => {});
              load();
            }}
            className="text-[12px] font-bold text-spring-deep hover:underline"
          >
            {t("shell.notif.readAll")}
          </button>
        </div>
        <div role="tablist" className="flex gap-1.5 px-3 py-2.5 border-b border-hairline-soft overflow-x-auto b-scroll">
          <button role="tab" aria-selected={!filter}
            onClick={() => setFilter(null)}
            className={`b-pill-tab !text-[12px] !py-1 !px-3 ${!filter ? "b-pill-tab-active" : ""}`}
          >
            {t("common.all")}
          </button>
          {CATS.map((c) => (
            <button role="tab" aria-selected={filter === c.key}
              key={c.key}
              onClick={() => setFilter(c.key)}
              className={`b-pill-tab !text-[12px] !py-1 !px-3 ${filter === c.key ? "b-pill-tab-active" : ""}`}
            >
              <span className={`b-dot ${c.dot}`} />
              {c.label}
              {counts[c.key] > 0 && <span className="opacity-70">({faNumber(counts[c.key])})</span>}
            </button>
          ))}
        </div>
        <div className="max-h-[46vh] overflow-y-auto b-scroll">
          {loading && items.length === 0 && (
            <div className="p-4 space-y-2">
              <div className="h-14 rounded-2xl b-shimmer" />
              <div className="h-14 rounded-2xl b-shimmer" />
            </div>
          )}
          {!loading && items.length === 0 && (
            <div className="py-10 text-center text-steel text-[14px]">
              <Bell className="w-8 h-8 mx-auto mb-2 opacity-40" />
              {t("shell.notif.none")}
            </div>
          )}
          {items.map((n) => (
            <Link
              key={n.id}
              href={n.link ?? "/app"}
              onClick={async () => {
                setOpen(false);
                if (!n.readAt) {
                  await apiPost("/api/notifications", { id: n.id }).catch(() => {});
                }
              }}
              className={`flex gap-3 px-4 py-3 border-b border-hairline-soft/60 hover:bg-spring-tint/50 transition-colors ${!n.readAt ? "bg-spring-tint/30" : ""}`}
            >
              <span className={`b-dot mt-1.5 shrink-0 cat-${n.category}`} />
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-2">
                  <span className="text-[12px] font-bold truncate">{n.title}</span>
                  {!n.readAt && <span className="w-1.5 h-1.5 rounded-full bg-spring shrink-0" />}
                </span>
                <span className="block text-[12px] text-steel line-clamp-2 leading-relaxed">{n.body}</span>
                <span className="block text-[12px] text-stone mt-0.5">{relativeTimeFa(n.createdAt)}</span>
              </span>
            </Link>
          ))}
        </div>
      </OriginPop>
    </>
  );
}

/* ============================================================
   جستجوی سراسری — پالت ⌘K با origin-aware ورود
   ============================================================ */
function UniversalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useLang();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<SearchResults>([]);
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ("");
      setResults([]);
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open]);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults([]);
      return;
    }
    setLoading(true);
    const id = setTimeout(async () => {
      try {
        const d = await apiGet<{ results: SearchResults }>(`/api/search?q=${encodeURIComponent(q.trim())}`);
        setResults(d.results);
      } catch { /* خالی */ } finally {
        setLoading(false);
      }
    }, 240);
    return () => clearTimeout(id);
  }, [q]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15 }}
          className="fixed inset-0 z-[80] flex items-start justify-center pt-[12vh] px-4 bg-ink-deep/45"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -6 }}
            transition={springRubber}
            style={{ transformOrigin: "top center" }}
            className="w-full max-w-xl b-card !rounded-[28px] overflow-hidden elev-3"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label={t("shell.search.global")}
          >
            <div className="flex items-center gap-3 px-5 h-16 border-b border-hairline-soft">
              <Search className="w-5 h-5 text-steel shrink-0" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t("shell.search.placeholderFull")}
                className="flex-1 bg-transparent outline-none text-[16px] text-ink placeholder:text-stone"
              />
              <kbd className="text-[12px] px-1.5 py-0.5 rounded-md bg-cloud text-steel border border-hairline font-mono">Esc</kbd>
            </div>
            <div className="max-h-[52vh] overflow-y-auto b-scroll">
              {loading && (
                <div className="p-4 space-y-2">
                  <div className="h-12 rounded-2xl b-shimmer" />
                  <div className="h-12 rounded-2xl b-shimmer" />
                </div>
              )}
              {!loading && q.trim().length >= 2 && results.length === 0 && (
                <div className="py-10 text-center text-steel text-[14px]">
                  <Search className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  {t("shell.search.noResults")}
                </div>
              )}
              {results.map((r, i) => (
                <motion.button
                  key={`${r.href}-${i}`}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03, duration: 0.2 }}
                  onClick={() => {
                    onClose();
                    router.push(r.href);
                  }}
                  className="w-full flex items-center gap-3 px-5 py-3 hover:bg-spring-tint/60 transition-colors text-start"
                >
                  <span className="b-badge b-badge-spring shrink-0">{r.type}</span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] font-bold truncate">{r.title}</span>
                    {r.subtitle && <span className="block text-[12px] text-steel truncate">{r.subtitle}</span>}
                  </span>
                </motion.button>
              ))}
              {q.trim().length < 2 && (
                <div className="p-6 text-center text-steel text-[12px]">
                  {t("shell.search.hintMin2")}
                </div>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
