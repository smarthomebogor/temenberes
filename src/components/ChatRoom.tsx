import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  MessageCircle,
  Moon,
  Send,
  ShieldCheck,
  Sun,
} from 'lucide-react';
import { subscribeSse } from '../lib/sse';
import {
  WA_NUMBER,
  buildCurhatLink,
  formatDateId,
  formatRupiah,
  normalizeWaPhone,
  type ChatMessage,
  type CurhatRoom,
  type SenderRole,
} from '../lib/types';

interface ChatRoomProps {
  roomId: string;
  roomKey: string | null;
  adminToken: string | null;
  onBack: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

function formatClockTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatElapsed(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function ChatRoom({
  roomId,
  roomKey,
  adminToken,
  onBack,
  isDark,
  onToggleTheme,
}: ChatRoomProps) {
  const [room, setRoom] = useState<CurhatRoom | null>(null);
  const [role, setRole] = useState<SenderRole>(adminToken ? 'admin' : 'customer');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [otherTyping, setOtherTyping] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [connectionState, setConnectionState] = useState<'connecting' | 'open' | 'reconnecting' | 'unauthorized'>(
    'connecting'
  );

  const listEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTypingSentRef = useRef<number>(0);
  const roleRef = useRef<SenderRole>(role);
  roleRef.current = role;

  const authHeaders: Record<string, string> = {};
  if (adminToken) {
    authHeaders.Authorization = `Bearer ${adminToken}`;
  } else if (roomKey) {
    authHeaders['x-room-key'] = roomKey;
  }

  const hasAuth = Boolean(adminToken || roomKey);

  // Real-time SSE connection
  useEffect(() => {
    if (!hasAuth) {
      setLoading(false);
      setError('Link ruang chat tidak lengkap. Pastikan Anda membuka link khusus dari admin WhatsApp.');
      return;
    }

    const controller = new AbortController();
    setError(null);

    subscribeSse({
      url: `/api/rooms/${encodeURIComponent(roomId)}/stream`,
      headers: authHeaders,
      signal: controller.signal,
      onStatusChange: (status) => {
        setConnectionState(status);
        if (status === 'unauthorized') {
          setLoading(false);
          setError('Akses ruang chat ditolak atau link sudah tidak berlaku.');
        }
      },
      onEvent: ({ event, data }) => {
        try {
          const parsed = JSON.parse(data);
          if (event === 'sync' && parsed?.room) {
            const nextRole: SenderRole = parsed.role === 'admin' ? 'admin' : 'customer';
            roleRef.current = nextRole;
            setRole(nextRole);
            setRoom(parsed.room as CurhatRoom);
            setLoading(false);
            setError(null);
          } else if (event === 'room:updated' && parsed?.id) {
            setRoom((prev) => {
              if (!prev) return parsed as CurhatRoom;
              return {
                ...prev,
                ...parsed,
                accessKey: prev.accessKey || parsed.accessKey,
                presence: parsed.presence || prev.presence,
              };
            });
          } else if (event === 'presence') {
            setRoom((prev) => (prev ? { ...prev, presence: parsed } : prev));
          } else if (event === 'message:created' && parsed?.message) {
            const incoming = parsed.message as ChatMessage;
            setRoom((prev) => {
              if (!prev) return prev;
              if (prev.messages.some((m) => m.id === incoming.id)) {
                return parsed.startedAt && !prev.startedAt ? { ...prev, startedAt: parsed.startedAt } : prev;
              }
              return {
                ...prev,
                startedAt: prev.startedAt || parsed.startedAt || null,
                messages: [...prev.messages, incoming],
              };
            });
            setOtherTyping(false);
          } else if (event === 'typing' && parsed?.role) {
            if (parsed.role !== roleRef.current) {
              setOtherTyping(Boolean(parsed.isTyping));
            }
          } else if (event === 'room:deleted') {
            setError('Ruang chat ini sudah dihapus oleh admin.');
            setRoom(null);
          }
        } catch {
          // ignore malformed payload
        }
      },
    });

    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, roomKey, adminToken]);

  // Clear typing indicator safely after timeout
  useEffect(() => {
    if (!otherTyping) return;
    const t = setTimeout(() => setOtherTyping(false), 4500);
    return () => clearTimeout(t);
  }, [otherTyping]);

  // Session elapsed timer
  useEffect(() => {
    if (!room?.startedAt || room.status !== 'active') return;
    const interval = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(interval);
  }, [room?.startedAt, room?.status]);

  // Auto-scroll to latest message
  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [room?.messages.length, otherTyping]);

  const notifyTyping = (isTyping: boolean) => {
    const now = Date.now();
    if (isTyping && now - lastTypingSentRef.current < 1800) return;
    lastTypingSentRef.current = now;
    void fetch(`/api/rooms/${encodeURIComponent(roomId)}/typing`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders,
      },
      body: JSON.stringify({ isTyping }),
    }).catch(() => {
      // non-critical
    });
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    if (room?.status !== 'active') return;
    notifyTyping(value.trim().length > 0);
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    typingTimerRef.current = setTimeout(() => notifyTyping(false), 2500);
  };

  const sendMessage = async () => {
    const text = draft.trim();
    if (!text || !room || sending) return;
    if (role === 'customer' && room.status !== 'active') return;

    const clientMsgId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

    const optimistic: ChatMessage = {
      id: clientMsgId,
      sender: role,
      text,
      createdAt: new Date().toISOString(),
    };

    setDraft('');
    setSending(true);
    notifyTyping(false);
    setRoom((prev) =>
      prev && !prev.messages.some((m) => m.id === clientMsgId)
        ? { ...prev, messages: [...prev.messages, optimistic] }
        : prev
    );

    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...authHeaders,
        },
        body: JSON.stringify({ text, clientMsgId }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setRoom((prev) =>
          prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== clientMsgId) } : prev
        );
        setDraft(text);
        setError(errData?.error || 'Gagal mengirim pesan.');
      }
    } catch {
      setRoom((prev) =>
        prev ? { ...prev, messages: prev.messages.filter((m) => m.id !== clientMsgId) } : prev
      );
      setDraft(text);
      setError('Koneksi terputus saat mengirim pesan. Coba lagi ya.');
    } finally {
      setSending(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessage();
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void sendMessage();
    }
  };

  const handleAdminStatusChange = async (nextStatus: 'active' | 'closed') => {
    if (!adminToken || !room) return;
    try {
      const res = await fetch(`/api/admin/rooms/${encodeURIComponent(room.id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (res.ok) {
        const data = await res.json();
        setRoom((prev) => (prev ? { ...prev, ...data.room, messages: prev.messages } : prev));
      }
    } catch {
      // ignore
    }
  };

  const handleCopyRoomLink = async () => {
    if (!room?.accessKey) return;
    const url = buildCurhatLink(room.id, room.accessKey);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore
    }
  };

  const otherOnline = room?.presence ? (role === 'admin' ? room.presence.customer : room.presence.admin) : false;
  const elapsedMs = room?.startedAt ? nowTick - new Date(room.startedAt).getTime() : 0;
  const waAdminHref = room
    ? `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(
        `Halo admin TemanBeres, saya menunggu aktivasi link khusus ruang chat Temani Curhat dengan kode sesi ${room.code}.`
      )}`
    : `https://wa.me/${WA_NUMBER}`;
  const waCustomerHref =
    role === 'admin' && room?.accessKey && normalizeWaPhone(room.customerWa)
      ? `https://wa.me/${normalizeWaPhone(room.customerWa)}?text=${encodeURIComponent(
          `Halo ${room.customerName}, ini link khusus ruang chat privat Temani Curhat kamu (kode ${room.code}):\n${buildCurhatLink(
            room.id,
            room.accessKey
          )}`
        )}`
      : null;

  return (
    <div className="min-h-screen h-[100dvh] flex flex-col bg-[var(--tb-bg)] text-[var(--tb-ink)]">
      {/* Header */}
      <header className="shrink-0 border-b border-[var(--tb-line)] bg-[var(--tb-box)]">
        <div className="mx-auto max-w-3xl px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali"
              className="w-9 h-9 rounded-full grid place-items-center text-[var(--tb-ink)] hover:bg-[var(--tb-bg)] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="min-w-0">
              <h1 className="font-display text-base font-bold leading-tight truncate">
                {role === 'admin' && room ? room.customerName : 'Ruang Curhat Privat'}
              </h1>
              {room && (
                <div className="flex items-center gap-1.5 text-[11px] text-[var(--tb-mute)] truncate tabular-nums">
                  <span>{room.code}</span>
                  <span aria-hidden="true">·</span>
                  <span>{room.durationHours} jam</span>
                  <span aria-hidden="true">·</span>
                  <span className={otherOnline ? 'font-semibold text-[var(--tb-brand)]' : ''}>
                    {otherTyping
                      ? 'Sedang mengetik...'
                      : otherOnline
                        ? role === 'admin'
                          ? 'Pelanggan online'
                          : 'Admin online'
                        : room.status === 'active'
                          ? 'Aktif'
                          : room.status === 'waiting'
                            ? 'Menunggu'
                            : 'Selesai'}
                  </span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {room?.startedAt && room.status === 'active' && (
              <span className="hidden sm:inline-flex items-center gap-1 text-xs font-mono font-semibold text-[var(--tb-mute)] tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {formatElapsed(elapsedMs)}
              </span>
            )}
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Ganti tema"
              className="w-9 h-9 rounded-full border border-[var(--tb-line)] grid place-items-center text-[var(--tb-ink)] hover:bg-[var(--tb-bg)] cursor-pointer"
            >
              {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Admin controls bar */}
        {role === 'admin' && room && (
          <div className="border-t border-[var(--tb-line)] bg-[var(--tb-bg)]/60">
            <div className="mx-auto max-w-3xl px-4 py-2 flex flex-wrap items-center gap-2">
              {room.accessKey && (
                <button
                  type="button"
                  onClick={handleCopyRoomLink}
                  className="h-8 px-3 rounded-lg border border-[var(--tb-line)] bg-[var(--tb-box)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--tb-soft)] whitespace-nowrap"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLink ? 'Link disalin' : 'Salin link'}</span>
                </button>
              )}
              {waCustomerHref && (
                <a
                  href={waCustomerHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-3 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                  style={{ backgroundColor: '#25D366', color: '#062612' }}
                >
                  <Send className="w-3 h-3" />
                  <span>Kirim link ke WA</span>
                </a>
              )}
              {room.status !== 'active' ? (
                <button
                  type="button"
                  onClick={() => handleAdminStatusChange('active')}
                  className="h-8 px-3 rounded-lg bg-[var(--tb-brand)] text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                >
                  Aktifkan ruang
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleAdminStatusChange('closed')}
                  className="h-8 px-3 rounded-lg border border-[var(--tb-line)] bg-[var(--tb-box)] text-xs font-semibold text-[var(--tb-mute)] hover:text-[var(--tb-ink)] cursor-pointer whitespace-nowrap"
                >
                  Tandai selesai
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      {/* Body */}
      <main className="flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto max-w-3xl">
          {loading ? (
            <div className="mt-10 text-center text-sm text-[var(--tb-mute)]">
              Membuka ruang chat privat...
            </div>
          ) : error && !room ? (
            <div className="mt-8 max-w-md mx-auto rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-6 text-center shadow-sm">
              <h2 className="font-display text-lg font-bold">Ruang chat tidak dapat dibuka</h2>
              <p className="mt-2 text-sm text-[var(--tb-mute)]">{error}</p>
              <button
                type="button"
                onClick={onBack}
                className="mt-4 h-10 px-5 rounded-xl bg-[var(--tb-brand)] text-white text-sm font-bold cursor-pointer"
              >
                Kembali ke TemanBeres
              </button>
            </div>
          ) : room?.status === 'waiting' && role === 'customer' ? (
            <div className="mt-6 max-w-md mx-auto rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-6 text-center shadow-sm">
              <div className="w-12 h-12 rounded-full bg-[var(--tb-soft)] text-[var(--tb-brand)] mx-auto grid place-items-center mb-3">
                <MessageCircle className="w-6 h-6" />
              </div>
              <h2 className="font-display text-xl font-bold">Menunggu admin mengaktifkan ruang</h2>
              <p className="mt-2 text-sm text-[var(--tb-mute)] leading-relaxed">
                Pesananmu dengan kode <b className="font-mono text-[var(--tb-ink)]">{room.code}</b> sudah tercatat. Begitu admin mengaktifkan link khusus setelah pesan WhatsApp masuk, halaman ini akan langsung terbuka otomatis.
              </p>
              <div className="mt-4 rounded-xl bg-[var(--tb-bg)] border border-[var(--tb-line)] p-3 text-xs text-[var(--tb-mute)] tabular-nums">
                {room.durationHours} jam · {formatDateId(room.scheduleDate)}, {room.scheduleTime} ·{' '}
                {formatRupiah(room.estimatedCost)}
              </div>
              <a
                href={waAdminHref}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-4 w-full h-11 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2"
                style={{ backgroundColor: '#25D366', color: '#062612' }}
              >
                <MessageCircle className="w-4 h-4" />
                <span>Hubungi admin di WhatsApp</span>
              </a>
            </div>
          ) : room ? (
            <div className="space-y-3 pb-4">
              {/* Calm welcome card */}
              <div className="rounded-2xl border border-[var(--tb-brand)]/25 bg-[var(--tb-soft)] px-4 py-3 text-xs leading-relaxed text-[var(--tb-ink)] flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-[var(--tb-brand)] shrink-0 mt-0.5" />
                <div>
                  <b>Ruang privat {room.customerName}</b> — didengarkan tanpa dihakimi. Ini layanan teman cerita, bukan pengganti psikolog. Kalau dalam keadaan darurat, segera hubungi <b>112</b>.
                </div>
              </div>

              {connectionState === 'reconnecting' && (
                <div className="text-center text-xs text-[var(--tb-mute)]">
                  Menyambung ulang koneksi chat...
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="text-center text-xs font-semibold text-rose-600 dark:text-rose-400"
                >
                  {error}
                </div>
              )}

              {room.messages.length === 0 ? (
                <div className="py-10 text-center text-sm text-[var(--tb-mute)]">
                  {role === 'admin'
                    ? 'Sapa pelanggan untuk memulai sesi curhat.'
                    : 'Ruang sudah aktif. Silakan mulai bercerita kapan pun kamu nyaman.'}
                </div>
              ) : (
                room.messages.map((msg) => {
                  const isMine = msg.sender === role;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[82%] sm:max-w-[70%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                          isMine
                            ? 'bg-[var(--tb-brand)] text-white rounded-br-sm'
                            : 'bg-[var(--tb-box)] text-[var(--tb-ink)] border border-[var(--tb-line)] rounded-bl-sm'
                        }`}
                      >
                        {msg.text}
                      </div>
                      <span className="mt-1 px-1 text-[11px] text-[var(--tb-mute)] tabular-nums">
                        {msg.sender === 'admin' ? 'TemanBeres' : room.customerName} · {formatClockTime(msg.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}

              {otherTyping && (
                <div className="flex items-start">
                  <div className="rounded-2xl rounded-bl-sm border border-[var(--tb-line)] bg-[var(--tb-box)] px-4 py-2 text-xs text-[var(--tb-mute)]">
                    {role === 'admin' ? `${room.customerName} sedang mengetik...` : 'TemanBeres sedang mengetik...'}
                  </div>
                </div>
              )}

              {room.status === 'closed' && (
                <div className="mt-4 rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 text-center text-sm">
                  <b className="font-display">Sesi curhat selesai</b>
                  <p className="mt-1 text-xs text-[var(--tb-mute)] tabular-nums">
                    Terima kasih sudah berbagi cerita. Perkiraan biaya: {formatRupiah(room.estimatedCost)} (bayar setelah sesi selesai).
                  </p>
                </div>
              )}

              <div ref={listEndRef} />
            </div>
          ) : null}
        </div>
      </main>

      {/* Message composer */}
      {room && (room.status === 'active' || (role === 'admin' && room.status === 'waiting')) && (
        <footer
          className="shrink-0 border-t border-[var(--tb-line)] bg-[var(--tb-box)] px-4 py-2.5"
          style={{ paddingBottom: 'calc(0.625rem + env(safe-area-inset-bottom))' }}
        >
          <form onSubmit={handleSubmit} className="mx-auto max-w-3xl flex items-end gap-2">
            <textarea
              rows={1}
              value={draft}
              onChange={(e) => handleDraftChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Tulis pesan..."
              className="flex-1 min-h-[44px] max-h-32 px-3.5 py-2.5 rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-[var(--tb-ink)] text-sm resize-none leading-snug"
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              aria-label="Kirim pesan"
              className="w-11 h-11 rounded-2xl bg-[var(--tb-brand)] text-white grid place-items-center shrink-0 cursor-pointer hover:opacity-95 disabled:opacity-45 transition-opacity"
            >
              <Send className="w-[18px] h-[18px]" />
            </button>
          </form>
        </footer>
      )}
    </div>
  );
}
