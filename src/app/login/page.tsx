"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { toast } from "sonner";
import { Loader2, ArrowRight, KeyRound, IdCard, Lock, Sprout, Fingerprint } from "lucide-react";
import { loginWithPasskey, passkeySupported } from "@/lib/passkey-client";
import { apiGet, apiPost, ApiClientError } from "@/lib/client";
import { enDigits } from "@/lib/persian";
import { useCountry } from "@/lib/country/client";
import { ThemeToggle } from "@/components/shared/theme-toggle";
import { LangProvider, useLang } from "@/lib/i18n";
import { CaptchaField, type CaptchaValue } from "@/components/shared/captcha-field";

export default function LoginPage() {
  return (
    <LangProvider>
      <LoginForm />
    </LangProvider>
  );
}

function LoginForm() {
  const router = useRouter();
  const { t } = useLang();
  // شاد فقط بسته ایران — ریجن‌های دیگر هیچ نامی از آن در ورود ندارند
  const { country } = useCountry();
  const shadEnabled = country.modules.shad !== false;
  const [nationalId, setNationalId] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoUrl, setLogoUrl] = useState("");

  // هویت بصری سفارشی (لوگوی سوپرادمین)
  useEffect(() => {
    apiGet<{ logoUrl: string }>("/api/public/branding")
      .then((d) => setLogoUrl(d.logoUrl || ""))
      .catch(() => {});
  }, []);

  useEffect(() => {
    apiGet<{ user?: unknown }>("/api/auth/me")
      .then(() => router.replace("/app"))
      .catch(() => {});
  }, [router]);

  // ── مرحله دوم ورود (2FA) — راند ۱۶ ──
  const [pending2fa, setPending2fa] = useState<string | null>(null);
  const [code2fa, setCode2fa] = useState("");

  // ── مرحلهٔ کد یکبارمصرف (OTP) — راند ۱۸ ──
  const [pendingOtp, setPendingOtp] = useState<{ token: string; maskedTo: string | null; channel: string; devCode?: string } | null>(null);
  const [codeOtp, setCodeOtp] = useState("");
  const [otpBusy, setOtpBusy] = useState(false);
  // راند ۱۹: کپچای مرحلهٔ OTP — پس از کدهای اشتباه پیاپی (رفتار مشکوک)
  const [otpCaptchaRequired, setOtpCaptchaRequired] = useState(false);

  // ── کپچای امن (راند ۱۷) — پس از تلاش‌های ناموفق ظاهر می‌شود ──
  const [captchaRequired, setCaptchaRequired] = useState(false);
  const [captcha, setCaptcha] = useState<CaptchaValue>({ token: "", answer: "" });
  // با هر خطای کپچا epoch بالا می‌رود → چالش تازه خودکار fetch می‌شود
  const [captchaEpoch, setCaptchaEpoch] = useState(0);
  const onLoginError = (err: unknown) => {
    if (err instanceof ApiClientError && err.captchaRequired) {
      setCaptchaRequired(true);
      setCaptchaEpoch((e) => e + 1); // چالش قبلی احتمالاً مصرف/منقضی شده — تازه بگیر
    }
    setError(err instanceof Error ? err.message : t("common.error"));
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const nid = enDigits(nationalId).trim();
    if (!/^\d{10}$/.test(nid)) {
      setError(t("auth.login.error.nationalId"));
      return;
    }
    if (!password) {
      setError(t("auth.login.error.password"));
      return;
    }
    setLoading(true);
    try {
      const res = await apiPost<{ ok: boolean; requires2fa?: boolean; requiresOtp?: boolean; pendingToken?: string; maskedTo?: string | null; channel?: string; devCode?: string }>("/api/auth/login", {
        nationalId: nid,
        password,
        ...(captchaRequired ? { captchaToken: captcha.token, captchaAnswer: enDigits(captcha.answer).replace(/[\s\u200c]/g, "") } : {}),
      });
      if (res.requiresOtp && res.pendingToken) {
        // ورود دومرحله‌ای با کد یکبارمصرف ایمیل/پیامک فعال است
        setPendingOtp({ token: res.pendingToken, maskedTo: res.maskedTo ?? null, channel: res.channel ?? "email", devCode: res.devCode });
        setCodeOtp("");
        setCaptchaRequired(false);
        setOtpCaptchaRequired(false);
        return;
      }
      if (res.requires2fa && res.pendingToken) {
        // حساب دو مرحله‌ای فعال دارد → فرم کد نمایش داده می‌شود
        setPending2fa(res.pendingToken);
        setCode2fa("");
        setCaptchaRequired(false);
        return;
      }
      toast.success("خوش آمدید! ورود موفق بود.");
      router.replace("/app");
    } catch (err) {
      onLoginError(err);
    } finally {
      setLoading(false);
    }
  }

  async function submitOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!pendingOtp) return;
    setError(null);
    const clean = enDigits(codeOtp).replace(/[^0-9]/g, "");
    if (clean.length !== 6) {
      setError("کد ۶ رقمی ارسال‌شده را وارد کنید.");
      return;
    }
    setOtpBusy(true);
    try {
      const res = await apiPost<{ ok: boolean; requires2fa?: boolean; pendingToken?: string }>("/api/auth/otp", {
        pendingToken: pendingOtp.token,
        code: clean,
        ...(otpCaptchaRequired ? { captchaToken: captcha.token, captchaAnswer: enDigits(captcha.answer).replace(/[\s\u200c]/g, "") } : {}),
      });
      if (res.requires2fa && res.pendingToken) {
        // OTP تأیید شد و حساب 2FA هم دارد → مرحلهٔ بعد
        setPendingOtp(null);
        setPending2fa(res.pendingToken);
        setCode2fa("");
        setOtpCaptchaRequired(false);
        return;
      }
      toast.success("خوش آمدید! ورود با کد یکبارمصرف موفق بود.");
      router.replace("/app");
    } catch (err) {
      if (err instanceof ApiClientError && err.captchaRequired) {
        setOtpCaptchaRequired(true);
        setCaptchaEpoch((e) => e + 1); // چالش تازه — قبلی احتمالاً مصرف شده
      }
      setError(err instanceof Error ? err.message : "خطا");
    } finally {
      setOtpBusy(false);
    }
  }

  async function resendOtp() {
    if (!pendingOtp || otpBusy) return;
    setOtpBusy(true);
    setError(null);
    try {
      const res = await apiPost<{ ok: boolean; maskedTo?: string | null; devCode?: string }>("/api/auth/otp", {
        pendingToken: pendingOtp.token,
        resend: true,
      });
      setPendingOtp({ ...pendingOtp, maskedTo: res.maskedTo ?? pendingOtp.maskedTo, devCode: res.devCode });
      setCodeOtp("");
      toast.success("کد جدید ارسال شد.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطا در ارسال مجدد");
    } finally {
      setOtpBusy(false);
    }
  }

  async function submit2fa(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = enDigits(code2fa).replace(/[^0-9A-Za-z-]/g, "");
    if (clean.length < 6) {
      setError("کد تأیید ۶ رقمی اپ احرازگر (یا کد بازیابی) را وارد کنید.");
      return;
    }
    setLoading(true);
    try {
      await apiPost("/api/auth/login2fa", {
        pendingToken: pending2fa,
        code: clean,
        ...(captchaRequired ? { captchaToken: captcha.token, captchaAnswer: enDigits(captcha.answer).replace(/[\s\u200c]/g, "") } : {}),
      });
      toast.success("خوش آمدید! ورود دو مرحله‌ای موفق بود.");
      router.replace("/app");
    } catch (err) {
      onLoginError(err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div data-bahar-login className="min-h-screen flex flex-col bg-background">
      <div className="relative z-10 flex items-center justify-between px-4 md:px-6 h-16 max-w-[82rem] w-full mx-auto">
        <Link href="/" className="flex items-center gap-2.5"><span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-spring shadow-lg shadow-spring/20"><Image src={logoUrl || "/logo.svg"} alt="بهار" width={27} height={27} className="h-7 w-7 object-contain" /></span><span className="flex flex-col"><b className="text-base font-black text-foreground">بهار</b><span className="text-[10px] text-steel">فضای کاری و مدیریت</span></span></Link>
        <div className="flex items-center gap-2">
          <ThemeToggle />
        </div>
      </div>
      <div className="relative flex-1 flex items-center justify-center px-4 py-10 md:px-6 lg:py-14 overflow-hidden">
        <div className="absolute inset-0 b-hero-grad b-aurora opacity-70" aria-hidden /><div aria-hidden="true" className="pointer-events-none absolute -top-36 end-[-6rem] h-[34rem] w-[34rem] rounded-full bg-spring/10 blur-3xl" /><div aria-hidden="true" className="pointer-events-none absolute -bottom-40 start-[-8rem] h-[32rem] w-[32rem] rounded-full bg-sky-400/10 blur-3xl" />
        <div className="relative mx-auto grid w-full max-w-[76rem] items-center gap-8 lg:grid-cols-[1fr_0.9fr] lg:gap-16">
          <aside className="relative hidden overflow-hidden rounded-[2rem] border border-spring/15 bg-card p-8 shadow-[0_30px_90px_-55px_rgba(37,99,235,0.45)] lg:block xl:p-11">
            <div aria-hidden="true" className="pointer-events-none absolute -end-24 -top-24 h-80 w-80 rounded-full bg-spring/10 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -start-24 h-80 w-80 rounded-full border border-spring/15" />
            <div className="relative">
              <span className="inline-flex items-center gap-2 rounded-full border border-spring/15 bg-spring-tint px-3 py-1.5 text-[11px] font-extrabold text-spring-deep">
                <Sprout className="h-3.5 w-3.5" />
                ورود امن به فضای کاری
              </span>
              <h2 className="mt-7 max-w-[12ch] text-4xl font-black leading-[1.5] tracking-tight text-foreground xl:text-5xl">
                همه چیز برای شروع، <span className="text-spring-deep">یک‌جا</span>
              </h2>
              <p className="mt-5 max-w-md text-sm leading-8 text-steel">
                از اینجا وارد فضای کاری بهار شوید؛ دسترسی‌ها و ابزارهای شما بر اساس نقش حساب کاربری نمایش داده می‌شود.
              </p>
              <div className="mt-10 grid grid-cols-2 gap-3">
                <div className="rounded-2xl border border-hairline-soft bg-background p-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-spring-tint text-spring-deep"><Fingerprint className="h-5 w-5" /></span>
                  <b className="mt-4 block text-sm text-foreground">ورود مطمئن</b>
                  <p className="mt-1 text-xs leading-6 text-steel">رمز، کلید عبور و تأیید دومرحله‌ای</p>
                </div>
                <div className="rounded-2xl border border-hairline-soft bg-background p-4">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-spring-tint text-spring-deep"><Lock className="h-5 w-5" /></span>
                  <b className="mt-4 block text-sm text-foreground">دسترسی نقش‌محور</b>
                  <p className="mt-1 text-xs leading-6 text-steel">نمایش امکانات متناسب با حساب شما</p>
                </div>
              </div>
              <div className="mt-10 flex items-center gap-3 border-t border-hairline-soft pt-6">
                <Image src={logoUrl || "/logo.svg"} alt="بهار" width={42} height={42} />
                <div>
                  <b className="block text-sm text-foreground">بهار</b>
                  <span className="text-xs text-steel">سامانه یکپارچه مدیریت و ارتباط</span>
                </div>
              </div>
            </div>
          </aside>
          <div className="relative mx-auto w-full max-w-md">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-steel hover:text-spring mb-6 transition-colors"
          >
            <ArrowRight className="w-4 h-4" /> بازگشت به صفحه اصلی
          </Link>

          <div className="b-card p-8 md:p-10 b-rise">
            <div className="flex flex-col items-center gap-3 mb-8">
              <Image src={logoUrl || "/logo.svg"} alt="بهار" width={52} height={52} />
              <h1 className="text-2xl font-bold b-grad-text">{t("auth.login.title")}</h1>
              <p className="t-sm text-steel text-center">
                {shadEnabled
                  ? t("auth.login.hint")
                  : "نام کاربری همه کاربران «کد ملی» است و رمز عبور به‌صورت تصادفی توسط سامانه ساخته و به شما تحویل داده می‌شود"}
              </p>
            </div>

            <form onSubmit={submit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold">{t("auth.login.username")}</span>
                <div className="relative">
                  <IdCard className="absolute end-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-stone" />
                  <input
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="username"
                    value={nationalId}
                    onChange={(e) => setNationalId(e.target.value)}
                    className="b-input pe-10 text-start tracking-widest"
                    placeholder="xxxxxxxxxx"
                    maxLength={12}
                  />
                </div>
              </label>

              <label className="flex flex-col gap-2">
                <span className="text-sm font-bold">{t("auth.login.password")}</span>
                <div className="relative">
                  <KeyRound className="absolute end-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-stone" />
                  <input
                    type="password"
                    dir="ltr"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="b-input pe-10 text-start"
                    placeholder="••••••••"
                  />
                </div>
              </label>

              {error && (
                <div className="b-card-sm !border-destructive/30 bg-destructive/5 text-destructive px-4 py-3 text-sm font-medium">
                  {error}
                </div>
              )}

              {/* ── کپچای امن — فقط پس از تلاش‌های ناموفق (رفتار مشکوک) ── */}
              {captchaRequired && (
                <div className="b-card-sm p-4 bg-spring-tint/30 !border-spring/25 b-rise">
                  <CaptchaField key={captchaEpoch} value={captcha} onChange={setCaptcha} />
                </div>
              )}

              <button type="submit" disabled={loading || Boolean(pending2fa) || Boolean(pendingOtp) || (captchaRequired && captcha.answer.trim().length === 0)} className="b-btn b-btn-spring w-full">
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : t("auth.login.submit")}
              </button>

              {/* ── ورود با Passkey (بدون رمز) ── */}
              {passkeySupported() && (
                <button
                  type="button"
                  disabled={passkeyBusy}
                  className="b-btn b-btn-soft w-full"
                  onClick={async () => {
                    const nid = enDigits(nationalId).trim();
                    if (!nid) { setError("برای ورود با کلید عبور، اول کد ملی را بنویسید."); return; }
                    setError(null);
                    setPasskeyBusy(true);
                    try {
                      await loginWithPasskey(nid);
                      toast.success("خوش آمدید! ورود با کلید عبور موفق بود.");
                      router.replace("/app");
                    } catch (err) {
                      setError(err instanceof Error ? err.message : "ورود با کلید عبور ناموفق بود.");
                    } finally { setPasskeyBusy(false); }
                  }}
                >
                  {passkeyBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
                  ورود با کلید عبور (Passkey)
                </button>
              )}

              {/* ── مرحلهٔ کد یکبارمصرف (راند ۱۸) ── */}
              {pendingOtp && (
                <div className="b-card-sm p-4 bg-spring-tint/40 !border-spring/30">
                  <b className="block text-sm mb-1 text-spring-deep">
                    کد یکبارمصرف ({pendingOtp.channel === "sms" ? "پیامک" : "ایمیل"})
                  </b>
                  <p className="text-xs text-steel leading-relaxed mb-3">
                    رمز درست بود — کد ۶ رقمی را که {pendingOtp.channel === "sms" ? "به موبایل" : "به ایمیل"}
                    {pendingOtp.maskedTo ? <> (<b dir="ltr" className="font-mono">{pendingOtp.maskedTo}</b>)</> : null} ارسال شد وارد کنید.
                    اعتبار کد ۵ دقیقه است.
                  </p>
                  <input
                    className="b-input text-start !font-mono !tracking-[0.35em]"
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    value={codeOtp}
                    onChange={(e) => setCodeOtp(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                    placeholder="- - - - - -"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submitOtp(e as unknown as React.FormEvent); } }}
                  />
                  {/* راند ۱۹: کپچای مرحلهٔ OTP — پس از کدهای اشتباه پیاپی */}
                  {otpCaptchaRequired && (
                    <div className="mt-3 b-rise">
                      <CaptchaField key={`otp-${captchaEpoch}`} value={captcha} onChange={setCaptcha} />
                    </div>
                  )}
                  <div className="flex gap-2 mt-3">
                    <button type="button" onClick={submitOtp} disabled={otpBusy || codeOtp.length < 6 || (otpCaptchaRequired && captcha.answer.trim().length === 0)} className="b-btn b-btn-spring flex-1">
                      {otpBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : "تأیید و ورود"}
                    </button>
                    <button type="button" onClick={resendOtp} disabled={otpBusy} className="b-btn b-btn-soft" title="ارسال مجدد کد">
                      ارسال مجدد
                    </button>
                    <button type="button" onClick={() => { setPendingOtp(null); setCodeOtp(""); setOtpCaptchaRequired(false); setError(null); }} className="b-btn b-btn-ghost">
                      بازگشت
                    </button>
                  </div>
                </div>
              )}

              {/* ── مرحله دوم: کد تأیید 2FA (راند ۱۶) ── */}
              {pending2fa && (
                <div className="b-card-sm p-4 bg-spring-tint/40 !border-spring/30">
                  <b className="block text-sm mb-1 text-spring-deep">تأیید دو مرحله‌ای</b>
                  <p className="text-xs text-steel leading-relaxed mb-3">
                    رمز درست بود — حالا کد ۶ رقمی فعلی را از اپ احرازگر (Google Authenticator / Aegis / …) وارد کنید.
                    اگر به اپ دسترسی ندارید، یکی از «کدهای بازیابی» (XXXX-XXXX) را وارد کنید.
                  </p>
                  <input
                    className="b-input text-start !font-mono !tracking-[0.3em]"
                    dir="ltr"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    value={code2fa}
                    onChange={(e) => setCode2fa(e.target.value)}
                    placeholder="------"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); submit2fa(e as unknown as React.FormEvent); } }}
                  />
                  <div className="flex gap-2 mt-3">
                    <button type="button" onClick={submit2fa} disabled={loading || code2fa.length < 6} className="b-btn b-btn-spring flex-1">
                      {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : "تأیید و ورود"}
                    </button>
                    <button type="button" onClick={() => { setPending2fa(null); setCode2fa(""); setError(null); }} className="b-btn b-btn-ghost">
                      بازگشت
                    </button>
                  </div>
                </div>
              )}
            </form>
          </div>

          <p className="t-cap text-stone text-center mt-6 flex items-center justify-center gap-1.5">
            <Lock className="w-3 h-3" /> پس از ورود اول، از پروفایل رمز عبور خود را تغییر دهید.
          </p>

          {/* حساب ندارید؟ → صفحه معرفی محصول */}
          <div className="b-card-sm mt-4 p-4 flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-spring-tint text-spring flex items-center justify-center shrink-0">
              <Sprout className="w-4 h-4" />
            </span>
            <div className="flex-1 min-w-0">
              <b className="text-xs block">حساب ندارید؟</b>
              <p className="text-xs text-steel leading-relaxed">بهار را از نزدیک ببینید؛ همهٔ قابلیت‌ها در یک صفحه.</p>
              <Link href="/introduce" className="shrink-0 text-xs font-extrabold text-spring-deep hover:underline">آشنایی بیشتر</Link>
            </div>
            
          </div>
          </div>
        </div>
      </div>
    </div>
  );
}
