"use client";

import { useCallback, useEffect, useState } from "react";

// ============================================================
// بهار | ابزار کلاینت API
// ============================================================

export class ApiClientError extends Error {
  status: number;
  code: string;
  shad?: boolean;
  captchaRequired?: boolean;
  constructor(status: number, code: string, message: string, shad?: boolean, captchaRequired?: boolean) {
    super(message);
    this.status = status;
    this.code = code;
    this.shad = shad;
    this.captchaRequired = captchaRequired;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    /* خالی */
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string; captchaRequired?: boolean } })?.error;
    throw new ApiClientError(
      res.status,
      err?.code ?? "ERROR",
      err?.message ?? "خطای ارتباط با سرور",
      err?.code === "TOO_LONG_SHAD",
      err?.captchaRequired === true
    );
  }
  return data as T;
}

export const apiGet = <T,>(url: string) => request<T>(url);
export const apiPost = <T,>(url: string, body?: unknown) =>
  request<T>(url, { method: "POST", body: JSON.stringify(body ?? {}) });
export const apiPatch = <T,>(url: string, body?: unknown) =>
  request<T>(url, { method: "PATCH", body: JSON.stringify(body ?? {}) });
export const apiPut = <T,>(url: string, body?: unknown) =>
  request<T>(url, { method: "PUT", body: JSON.stringify(body ?? {}) });
export const apiDelete = <T,>(url: string) => request<T>(url, { method: "DELETE" });

/** هوک دریافت داده با رفرش دستی */
export function useApi<T>(url: string | null, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!url);
  const [error, setError] = useState<string | null>(null);
  const refetch = useCallback(async () => {
    if (!url) return;
    setLoading(true);
    setError(null);
    try {
      const d = await request<T>(url);
      setData(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "خطا");
    } finally {
      setLoading(false);
    }
  }, [url]);

  // با تغییر آدرس یا وابستگی‌ها، وضعیت بارگذاری را در مرحلهٔ رندر
  // تنظیم می‌کنیم (الگوی رسمی ری‌اکت)، نه داخل افکت؛ دادهٔ قبلی فقط
  // وقتی کنار می‌رود که آدرس خالی شود، دقیقاً مثل رفتار قبلی.
  const [prevUrl, setPrevUrl] = useState(url);
  if (url !== prevUrl) {
    setPrevUrl(url);
    if (!url) {
      setData(null);
      setLoading(false);
    } else {
      setLoading(true);
      setError(null);
    }
  }
  // همهٔ وابستگی‌هایی که فراخوان‌ها می‌دهند مقدارهای اولیه‌اند
  // (رشته/عدد/بولین)؛ کلیدِ سریال‌شده دقیقاً وقتی عوض می‌شود که
  // یکی از مقدارها عوض شده باشد.
  const depsKey = JSON.stringify(deps.map((d) => `${typeof d}:${String(d)}`));
  const [prevDepsKey, setPrevDepsKey] = useState(depsKey);
  if (url && depsKey !== prevDepsKey) {
    setPrevDepsKey(depsKey);
    setLoading(true);
    setError(null);
  }

  // واکشی داخل افکت؛ setState فقط در ادامه‌های ناهمگام (then/catch)
  // رخ می‌دهد، پس رندرِ زنجیره‌ای ندارد. پرچم cancelled نتیجهٔ
  // واکشیِ قدیمی را که دیر رسیده دور می‌اندازد.
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    request<T>(url)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : "خطا");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [url, depsKey]);

  return { data, loading, error, refetch, setData };
}

/** هوک نظرسنجی دوره‌ای (پیام‌رسان) */
export function usePolling<T>(url: string | null, intervalMs = 6000) {
  const { data, loading, error, refetch, setData } = useApi<T>(url);
  useEffect(() => {
    if (!url) return;
    const id = setInterval(() => {
      request<T>(url).then(setData).catch(() => {});
    }, intervalMs);
    return () => clearInterval(id);
  }, [url, intervalMs, setData]);
  return { data, loading, error, refetch, setData };
}
