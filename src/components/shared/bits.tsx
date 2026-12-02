"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Inbox, AlertTriangle } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { faNumber } from "@/lib/persian";
import { useLang } from "@/lib/i18n";

/** شمارندهٔ متحرک اعداد (الگوی NumberTicker) — از صفر تا مقدار با شتاب‌نرم */
export function CountUp({ value }: { value: number }) {
  const [shown, setShown] = useState(0);
  const ref = useRef<number>(0);
  useEffect(() => {
    const from = ref.current;
    const to = value;
    if (from === to) { setShown(to); return; }
    const start = performance.now();
    const dur = 700;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / dur);
      const eased = 1 - Math.pow(1 - p, 3);
      const cur = Math.round(from + (to - from) * eased);
      setShown(cur);
      if (p < 1) raf = requestAnimationFrame(tick);
      else ref.current = to;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{faNumber(shown)}</>;
}

export function PageHeader({
  title, desc, action, eyebrow, grad = false,
}: {
  title: string;
  desc?: string;
  action?: React.ReactNode;
  eyebrow?: string;
  grad?: boolean;
}) {
  return (
    <header
      data-bahar-page-heading
      className={`b-rise no-print relative mb-6 flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-2xl border border-hairline-soft bg-card px-5 py-5 md:mb-8 md:rounded-[1.6rem] md:px-7 md:py-6 ${grad ? "shadow-[0_18px_55px_-42px_rgba(37,99,235,0.55)]" : ""}`}
    >
      <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1.5 bg-spring" />
      {grad && (
        <span aria-hidden="true" className="pointer-events-none absolute -start-10 -top-16 h-44 w-44 rounded-full bg-spring/10 blur-3xl" />
      )}
      <div className="relative flex min-w-0 flex-1 items-start gap-4">
        <span className="mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-spring-tint">
          <span className="h-3 w-3 rounded-full bg-spring shadow-[0_0_0_6px_rgba(37,99,235,0.10)]" />
        </span>
        <div className="flex min-w-0 flex-col gap-1.5">
          <span className="text-[10px] font-black tracking-wide text-spring-deep">{eyebrow ?? "فضای کاری بهار"}</span>
          <h1 className="text-[24px] font-black leading-[1.35] tracking-tight text-foreground md:text-[32px]">
            {title}
          </h1>
          {desc && <p className="max-w-3xl text-[12px] leading-7 text-steel md:text-[13px]">{desc}</p>}
        </div>
      </div>
      {action && <div className="relative flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
    </header>
  );
}

export function StatCard({
  icon: Icon, label, value, tone = "spring", hint,
}: {
  icon: LucideIcon;
  label: string;
  value: React.ReactNode;
  tone?: "spring" | "ink" | "blossom" | "soft" | "warning";
  hint?: string;
}) {
  const display = typeof value === "number" ? <CountUp value={value} /> : value;
  const tones: Record<string, string> = {
    spring: "bg-spring text-primary-foreground",
    ink: "bg-invert text-invert-foreground",
    blossom: "bg-blossom text-blossom-foreground",
    soft: "bg-spring-tint text-spring",
    warning: "bg-warning text-warning-foreground",
  };
  return (
    <article className="b-card-sm b-rise b-card-hover bahar-stat-card p-4 sm:p-5 flex items-center gap-3 sm:gap-4">
      <span className={`bahar-stat-icon w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${tones[tone]}`}>
        <Icon className="w-5 h-5" />
      </span>
      <div className="flex flex-col min-w-0 gap-1">
        <span className="text-[22px] sm:text-[25px] font-bold leading-tight tracking-tight tabular-nums">{display}</span>
        <span className="text-[12px] text-steel leading-snug line-clamp-2 [word-break:break-word]">{label}</span>
        {hint && <span className="text-[12px] text-stone truncate">{hint}</span>}
      </div>
    </article>
  );
}

export function LoadingBlock({ label }: { label?: string }) {
  const { t } = useLang();
  const text = label ?? t("common.loading");
  return (
    <div className="flex flex-col gap-4 py-6" role="status" aria-label={text}>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="b-card-sm p-5 flex items-center gap-4">
            <span className="w-11 h-11 rounded-full b-shimmer shrink-0" />
            <span className="flex flex-col gap-2 flex-1">
              <span className="h-4 w-2/3 rounded-md b-shimmer" />
              <span className="h-3 w-1/2 rounded-md b-shimmer" />
            </span>
          </div>
        ))}
      </div>
      <div className="b-card-sm p-6 flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-4 rounded-md b-shimmer" style={{ width: `${88 - i * 14}%` }} />
        ))}
      </div>
      <span className="flex items-center justify-center gap-2 text-steel t-sm">
        <Loader2 className="w-4 h-4 animate-spin text-spring" /> {text}
      </span>
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox, title, desc, action,
}: {
  icon?: LucideIcon;
  title: string;
  desc?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="b-card-sm bahar-empty-state p-10 flex flex-col items-center text-center gap-3">
      <span className="w-14 h-14 rounded-[1.25rem] bg-spring-tint text-spring flex items-center justify-center">
        <Icon className="w-7 h-7" />
      </span>
      <h3 className="font-bold text-[16px] text-ink">{title}</h3>
      {desc && <p className="t-sm text-steel max-w-sm leading-7">{desc}</p>}
      {action}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="b-card-sm !border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3 text-destructive">
      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0 space-y-3">
        <span className="text-[14px] font-medium leading-relaxed block">{message}</span>
        {onRetry && (
          <button type="button" className="b-btn b-btn-ghost min-h-11" onClick={onRetry}>
            تلاش دوباره
          </button>
        )}
      </div>
    </div>
  );
}

export function RoleBadge({ role }: { role: string }) {
  const { t } = useLang();
  const map: Record<string, string> = {
    SUPER_ADMIN: "b-badge-ink",
    ADMIN: "b-badge-ink",
    MANAGER: "b-badge-spring",
    DEPUTY: "b-badge-blossom",
    TEACHER: "b-badge-neutral",
    CUSTODIAN: "b-badge-neutral",
    STUDENT: "b-badge-neutral",
    PARENT: "b-badge-neutral",
  };
  const labels: Record<string, string> = {
    SUPER_ADMIN: t("role.badge.superAdmin"),
    ADMIN: t("role.badge.admin"),
    MANAGER: t("role.badge.manager"),
    DEPUTY: t("role.badge.deputy"),
    TEACHER: t("role.badge.teacher"),
    CUSTODIAN: t("role.badge.custodian"),
    STUDENT: t("role.badge.student"),
    PARENT: t("role.badge.parent"),
  };
  return <span className={`b-badge ${map[role] ?? "b-badge-neutral"}`}>{labels[role] ?? role}</span>;
}

export function StatusBadge({ ok, okLabel, badLabel }: { ok: boolean; okLabel: string; badLabel: string }) {
  return <span className={`b-badge ${ok ? "b-badge-success" : "b-badge-critical"}`}>{ok ? okLabel : badLabel}</span>;
}
