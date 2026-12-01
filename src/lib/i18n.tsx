"use client";

// بهار فقط فارسی است؛ این provider صرفاً کاتالوگ ثابت فارسی را برای اجزای فعلی فراهم می‌کند.
import { createContext, useContext } from "react";
import { CATALOG } from "@/lib/langs";

const PERSIAN = {
  code: "fa",
  name: "فارسی",
  nativeName: "فارسی",
  direction: "rtl" as const,
  strings: {} as Record<string, string>,
};

const LangCtx = createContext({
  lang: PERSIAN,
  t: (key: string): string => CATALOG[key] ?? key,
  ready: true,
});

export function LangProvider({ children }: { children: React.ReactNode }) {
  return (
    <LangCtx.Provider value={{
      lang: PERSIAN,
      t: (key: string) => CATALOG[key] ?? key,
      ready: true,
    }}>
      {children}
    </LangCtx.Provider>
  );
}

export function useLang() {
  return useContext(LangCtx);
}
