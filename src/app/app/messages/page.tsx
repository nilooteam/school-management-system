"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { LockKeyhole, MessageCircle, Send, ShieldCheck, Loader2, RefreshCw, UserPlus } from "lucide-react";
import { useApi } from "@/lib/client";
import { UserAvatar } from "@/components/shared/user-avatar";
import { useShellUser } from "@/components/app-shell/app-shell";
import { formatTimeFa } from "@/lib/persian";
import type { AvatarParams } from "@/lib/avatar";
import {
  acceptE2EEInvites,
  createE2EEDirectConversation,
  decryptE2EEMessages,
  fetchE2EEMessages,
  flushE2EEOutbox,
  getE2EEConversationCursor,
  listE2EEConversations,
  listLocalE2EEDevices,
  publishE2EEKeyPackage,
  registerE2EEDevice,
  sendE2EEMessage,
} from "@/lib/e2ee-client";

type Contact = {
  id: string;
  firstName: string;
  lastName: string;
  role: string;
  shadNumber?: string | null;
  profileImageType?: "upload" | "avatar" | null;
  photoUrl?: string | null;
  avatar?: AvatarParams | null;
};
type Conversation = {
  id: string;
  mlsGroupId: string;
  kind: "DIRECT" | "GROUP";
  members: Array<{
    userId: string;
    user: { firstName: string; lastName: string; role: string };
    device: { id: string; mlsIdentity: string | null; signingPublicKey: string; status: string };
  }>;
  updatedAt: string;
};
type SecureMessage = { id: string; senderUserId: string; createdAt: string; body: string };

export default function MessagesPage() {
  const { user } = useShellUser();
  const { data: contactsData, error: contactsError } = useApi<{ contacts: Contact[] }>("/api/messages/contacts");
  const [deviceId, setDeviceId] = useState("");
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [active, setActive] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<SecureMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [creatingFor, setCreatingFor] = useState("");
  const [error, setError] = useState("");
  const [deviceWarning, setDeviceWarning] = useState("");
  const cursorRef = useRef("");
  const pollLockRef = useRef(false);

  const refreshConversations = useCallback(async (id: string) => {
    const next = await listE2EEConversations(id);
    setConversations(next);
    return next;
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError("");
      try {
        const [localDevices, serverResponse] = await Promise.all([
          listLocalE2EEDevices(),
          fetch("/api/e2ee/devices", { credentials: "same-origin", cache: "no-store" }),
        ]);
        const serverData = await serverResponse.json() as { devices?: Array<{ id: string; status: string }> };
        if (!serverResponse.ok) throw new Error("فهرست دستگاه‌های پیام‌رسان امن دریافت نشد.");
        const activeServerDevices = (serverData.devices ?? []).filter((item) => item.status === "ACTIVE");
        let current = localDevices.find((item) => item.userId === user.id && activeServerDevices.some((remote) => remote.id === item.deviceId));
        if (!current) {
          if (activeServerDevices.length > 0) {
            throw new Error("برای این حساب دستگاه فعال دیگری ثبت شده که کلید خصوصی آن در این مرورگر موجود نیست. برای جلوگیری از ساخت هویت متناقض، ابتدا دستگاه قبلی باید از بخش مدیریت دستگاه‌ها لغو شود.");
          }
          const registered = await registerE2EEDevice(user.id);
          current = { deviceId: registered.id, userId: user.id, label: registered.label, createdAt: Date.now() };
        }
        if (activeServerDevices.length > 1) {
          setDeviceWarning("فعلاً هر حساب باید فقط یک دستگاه فعال داشته باشد؛ پشتیبانی امن از چنددستگاهی و همگام‌سازی تغییر epoch هنوز در حال تکمیل است.");
        } else {
          setDeviceWarning("");
        }
        if (cancelled) return;
        setDeviceId(current.deviceId);
        await flushE2EEOutbox(current.deviceId);
        await publishE2EEKeyPackage(current.deviceId);
        await acceptE2EEInvites(current.deviceId);
        const next = await refreshConversations(current.deviceId);
        if (!cancelled && next.length > 0) setActive(next[0]);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "راه‌اندازی پیام‌رسان امن ناموفق بود.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id, refreshConversations]);

  const loadNewMessages = useCallback(async (conversation: Conversation, id: string, initial = false) => {
    if (pollLockRef.current) return;
    pollLockRef.current = true;
    try {
      if (initial) cursorRef.current = await getE2EEConversationCursor(id, conversation.id);
      const encrypted = await fetchE2EEMessages(id, conversation.id, cursorRef.current || undefined);
      if (encrypted.length === 0) return;
      const expectedMembers = conversation.members.map((member) => {
        if (!member.device.mlsIdentity || member.device.status !== "ACTIVE") {
          throw new Error("یکی از اعضای گفتگو هویت MLS تأییدشده ندارد.");
        }
        return { mlsIdentity: member.device.mlsIdentity, signingPublicKey: member.device.signingPublicKey };
      });
      const decrypted = await decryptE2EEMessages(id, conversation.mlsGroupId, conversation.id, expectedMembers, encrypted);
      const lastId = encrypted[encrypted.length - 1]?.id;
      if (lastId) cursorRef.current = lastId;
      if (decrypted.length) {
        setMessages((previous) => {
          const known = new Set(previous.map((message) => message.id));
          return [...previous, ...decrypted.filter((message) => !known.has(message.id))];
        });
      }
    } catch (cause) {
      if (initial) setError(cause instanceof Error ? cause.message : "خواندن پیام‌های رمزگذاری‌شده ناموفق بود.");
      else console.error("E2EE message polling failed", cause);
    } finally {
      pollLockRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!active || !deviceId) {
      cursorRef.current = "";
      return;
    }
    cursorRef.current = "";
    void loadNewMessages(active, deviceId, true);
    const timer = window.setInterval(() => void loadNewMessages(active, deviceId), 4000);
    return () => window.clearInterval(timer);
  }, [active?.id, active?.mlsGroupId, deviceId, loadNewMessages]);

  function selectConversation(conversation: Conversation) {
    setMessages([]);
    cursorRef.current = "";
    setActive(conversation);
  }

  async function startConversation(contact: Contact) {
    if (!deviceId || creatingFor) return;
    setCreatingFor(contact.id);
    setError("");
    try {
      const conversation = await createE2EEDirectConversation(user.id, deviceId, contact.id);
      const next = await refreshConversations(deviceId);
      const created = next.find((item) => item.id === conversation.id);
      if (!created) throw new Error("گفتگوی ساخته‌شده در فهرست دستگاه پیدا نشد.");
      setMessages([]);
      cursorRef.current = "";
      setActive(created);
      toast.success("گفتگوی رمزگذاری‌شده ساخته شد.");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "ساخت گفتگوی امن ناموفق بود.";
      setError(message);
      toast.error(message);
    } finally {
      setCreatingFor("");
    }
  }

  async function send() {
    if (!active || !deviceId || !draft.trim() || sending) return;
    const value = draft.trim();
    setSending(true);
    setError("");
    try {
      const sent = await sendE2EEMessage(deviceId, active.id, active.mlsGroupId, value);
      setDraft("");
      setMessages((previous) => [...previous, {
        id: sent.id,
        senderUserId: user.id,
        createdAt: sent.createdAt,
        body: value,
      }]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "ارسال پیام رمزگذاری‌شده ناموفق بود.";
      setError(message);
      toast.error(message);
    } finally {
      setSending(false);
    }
  }

  const contacts = contactsData?.contacts ?? [];
  const activePartner = active?.members.find((member) => member.userId !== user?.id);
  const activePartnerName = activePartner ? `${activePartner.user.firstName} ${activePartner.user.lastName}` : "گفتگوی امن";

  return (
    <div className="flex flex-col gap-5">
      <header className="flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
            <LockKeyhole className="w-5 h-5 text-spring" />
            پیام‌رسان امن بهار
          </h1>
          <p className="t-sm text-steel mt-1">پیام‌ها روی دستگاه شما رمزگذاری و فقط روی دستگاه اعضای گفتگو رمزگشایی می‌شوند.</p>
        </div>
        <span className="b-badge b-badge-success flex items-center gap-1"><ShieldCheck className="w-3.5 h-3.5" /> رمزگذاری سرتاسری MLS</span>
      </header>

      {deviceWarning && <div className="b-card-sm p-3 text-sm text-warning-deep">{deviceWarning}</div>}
      {error && <div className="b-card-sm p-3 text-sm text-destructive" role="alert">{error}</div>}

      {loading ? (
        <div className="b-card p-10 flex items-center justify-center gap-3 text-steel"><Loader2 className="w-5 h-5 animate-spin" /> راه‌اندازی دستگاه و کلیدهای رمزنگاری…</div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] gap-4 min-h-[65vh]">
          <aside className="b-card-sm p-3 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <b className="text-sm">گفتگوها</b>
              <button className="b-btn b-btn-ghost b-btn-sm" onClick={() => deviceId && refreshConversations(deviceId)} aria-label="تازه‌سازی"><RefreshCw className="w-4 h-4" /></button>
            </div>
            {conversations.map((conversation) => {
              const partner = conversation.members.find((member) => member.userId !== user?.id);
              const name = partner ? `${partner.user.firstName} ${partner.user.lastName}` : "گفتگوی شخصی";
              return (
                <button key={conversation.id} onClick={() => selectConversation(conversation)} className={`b-btn b-btn-ghost w-full text-start justify-start p-3 ${active?.id === conversation.id ? "bg-spring-tint" : ""}`}>
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span className="truncate">{name}</span>
                  <LockKeyhole className="w-3.5 h-3.5 ms-auto text-spring shrink-0" />
                </button>
              );
            })}
            <hr className="border-hairline-soft" />
            <b className="text-sm">گفتگوی جدید</b>
            <div className="max-h-80 overflow-y-auto flex flex-col gap-1">
              {contacts.map((contact) => {
                const existing = conversations.some((conversation) => conversation.kind === "DIRECT" && conversation.members.some((member) => member.userId === contact.id));
                return (
                  <button key={contact.id} disabled={existing || Boolean(creatingFor)} onClick={() => startConversation(contact)} className="b-btn b-btn-ghost w-full text-start justify-start p-2.5 disabled:opacity-50">
                    <UserAvatar user={contact} size={32} />
                    <span className="text-sm truncate flex-1">{contact.firstName} {contact.lastName}</span>
                    {creatingFor === contact.id ? <Loader2 className="w-4 h-4 animate-spin" /> : existing ? <LockKeyhole className="w-3.5 h-3.5 text-spring" /> : <UserPlus className="w-4 h-4" />}
                  </button>
                );
              })}
              {contactsError && <p className="text-xs text-destructive">{String(contactsError)}</p>}
            </div>
          </aside>

          <section className="b-card-sm p-0 overflow-hidden flex flex-col min-h-[60vh]">
            {!active ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-3 p-8 text-center">
                <LockKeyhole className="w-10 h-10 text-spring" />
                <b>یک گفتگوی امن انتخاب کنید</b>
                <p className="t-sm text-steel">برای شروع، مخاطبی را از فهرست «گفتگوی جدید» انتخاب کنید.</p>
              </div>
            ) : (
              <>
                <div className="p-4 border-b border-hairline-soft flex items-center gap-2">
                  <LockKeyhole className="w-4 h-4 text-spring" />
                  <b className="text-sm">{activePartnerName}</b>
                  <span className="text-xs text-spring ms-auto">رمزگذاری سرتاسری فعال</span>
                </div>
                <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
                  {messages.map((message) => {
                    const mine = message.senderUserId === user?.id;
                    return (
                      <div key={message.id} className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${mine ? "self-end bg-spring text-white" : "self-start bg-cloud text-ink"}`}>
                        <p className="whitespace-pre-wrap break-words">{message.body}</p>
                        <span className={`block text-[10px] mt-1 ${mine ? "text-white/75" : "text-stone"}`}>{formatTimeFa(message.createdAt)}</span>
                      </div>
                    );
                  })}
                  {messages.length === 0 && <p className="text-sm text-steel text-center py-10">هنوز پیامی در این گفتگوی رمزگذاری‌شده نیست.</p>}
                </div>
                <form className="p-3 border-t border-hairline-soft flex items-end gap-2" onSubmit={(event) => { event.preventDefault(); void send(); }}>
                  <textarea value={draft} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} rows={2} maxLength={4000} placeholder="پیام محرمانه خود را بنویسید…" className="b-input flex-1 resize-none" />
                  <button type="submit" disabled={sending || !draft.trim()} className="b-btn b-btn-spring !min-h-11 w-11 !px-0" aria-label="ارسال پیام">
                    {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                  </button>
                </form>
              </>
            )}
          </section>
        </div>
      )}
      <p className="text-xs text-stone">مدیر سامانه نیز محتوای پیام‌های E2EE را نمی‌تواند بخواند. حذف دستگاه بدون چرخش مجدد کلید گروه، لغو رمزنگاری‌شده کامل محسوب نمی‌شود.</p>
    </div>
  );
}
