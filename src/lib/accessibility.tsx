"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore, type ReactNode } from "react";

/* ============================================================
   بهار | دسترس‌پذیری به‌عنوان قابلیت محصول
   تنظیم‌ها روی همین دستگاه ذخیره می‌شوند (localStorage) و با
   data-attribute روی <html> به کل سامانه اعمال می‌شوند تا هیچ
   صفحه‌ای جدا از این سیستم نباشد:
   - اندازهٔ متن: کوچک / معمولی / بزرگ / خیلی‌بزرگ
   - کنتراست بالا: متن و حاشیه‌ها تیره‌تر و خواناتر
   - حالت کم‌حواس‌پرتی: سایه‌ها و عناصر تزئینی متحرک پنهان
   - کاهش حرکت: همهٔ انیمیشن/ترنزیشن‌ها خاموش
   میان‌برهای صفحه‌کلید سراسری: / یا ⌘K برای جستجو (از قبل در
   پوسته بود)، Tab برای حرکت، و لینک «پرش به محتوا» در بالای
   هر صفحهٔ داخل پوسته.
   ============================================================ */

export type A11ySize = "small" | "normal" | "large" | "xlarge";
export type A11ySettings = {
  size: A11ySize;
  highContrast: boolean;
  lowDistraction: boolean;
  reduceMotion: boolean;
};

export const DEFAULT_A11Y: A11ySettings = { size: "normal", highContrast: false, lowDistraction: false, reduceMotion: false };
const STORAGE_KEY = "bahar_a11y";

export function applyA11y(s: A11ySettings) {
  if (typeof document === "undefined") return;
  const el = document.documentElement;
  el.dataset.a11ySize = s.size;
  el.dataset.a11yContrast = s.highContrast ? "high" : "normal";
  el.dataset.a11yDistraction = s.lowDistraction ? "on" : "off";
  el.dataset.a11yMotion = s.reduceMotion ? "reduce" : "auto";
}

function parseA11y(raw: string | null): A11ySettings {
  if (!raw) return DEFAULT_A11Y;
  try {
    const parsed = JSON.parse(raw) as Partial<A11ySettings>;
    return {
      size: ["small", "normal", "large", "xlarge"].includes(String(parsed.size)) ? (parsed.size as A11ySize) : "normal",
      highContrast: Boolean(parsed.highContrast),
      lowDistraction: Boolean(parsed.lowDistraction),
      reduceMotion: Boolean(parsed.reduceMotion),
    };
  } catch {
    return DEFAULT_A11Y;
  }
}

// تنظیم‌ها در localStorage زندگی می‌کنند و با useSyncExternalStore
// خوانده می‌شوند؛ پس هیچ setStateای داخل افکت لازم نیست. عکسِ
// خوانده‌شده کش می‌شود تا getSnapshot همیشه همان ارجاع را برگرداند.
let cachedSettings: A11ySettings = DEFAULT_A11Y;
let cachedRaw: string | null = null;
const a11yListeners = new Set<() => void>();

function readA11ySnapshot(): A11ySettings {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    raw = null;
  }
  if (raw === cachedRaw) return cachedSettings;
  cachedRaw = raw;
  cachedSettings = parseA11y(raw);
  return cachedSettings;
}

function getA11yServerSnapshot(): A11ySettings {
  return DEFAULT_A11Y;
}

function subscribeA11y(onChange: () => void) {
  a11yListeners.add(onChange);
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) onChange();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    a11yListeners.delete(onChange);
    window.removeEventListener("storage", onStorage);
  };
}

function emitA11yChange() {
  a11yListeners.forEach((cb) => cb());
}

const A11yContext = createContext<{ settings: A11ySettings; update: (patch: Partial<A11ySettings>) => void }>({
  settings: DEFAULT_A11Y,
  update: () => {},
});

export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const settings = useSyncExternalStore(subscribeA11y, readA11ySnapshot, getA11yServerSnapshot);
  useEffect(() => {
    applyA11y(settings);
  }, [settings]);
  const update = useCallback((patch: Partial<A11ySettings>) => {
    const next = { ...readA11ySnapshot(), ...patch };
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ذخیرهٔ محلی در دسترس نیست */
    }
    applyA11y(next);
    emitA11yChange();
  }, []);
  return <A11yContext.Provider value={{ settings, update }}>{children}</A11yContext.Provider>;
}

export function useAccessibility() {
  return useContext(A11yContext);
}

/** لینک «پرش به محتوا» — اولین عنصر قابل فوکوس هر صفحهٔ داخل پوسته. */
export function SkipLink() {
  return (
    <a href="#main-content" className="b-skip-link">
      پرش به محتوای اصلی
    </a>
  );
}
