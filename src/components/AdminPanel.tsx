import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  Lock,
  LogOut,
  MessageCircle,
  Moon,
  Plus,
  Send,
  Sun,
  Trash2,
} from 'lucide-react';
import { subscribeSse } from '../lib/sse';
import {
  formatDateId,
  formatRupiah,
  normalizeWaPhone,
  type AdminRoomSummary,
  type RoomStatus,
} from '../lib/types';

interface AdminPanelProps {
  token: string | null;
  onTokenChange: (token: string | null) => void;
  onBack: () => void;
  onOpenRoomAsAdmin: (roomId: string) => void;
  isDark: boolean;
  onToggleTheme: () => void;
}

type FilterKey = 'all' | RoomStatus;

const STATUS_LABEL: Record<RoomStatus, string> = {
  waiting: 'Menunggu link',
  active: 'Aktif',
  closed: 'Selesai',
};

export function AdminPanel({
  token,
  onTokenChange,
  onBack,
  onOpenRoomAsAdmin,
  isDark,
  onToggleTheme,
}: AdminPanelProps) {
  const [authLoading, setAuthLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [usesEnvPasscode, setUsesEnvPasscode] = useState(false);
  const [passcode, setPasscode] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [rooms, setRooms] = useState<AdminRoomSummary[]>([]);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [streamStatus, setStreamStatus] = useState<'connecting' | 'open' | 'reconnecting' | 'unauthorized'>('connecting');
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [baseUrl, setBaseUrl] = useState<string>(() => window.location.origin);
  const [lastCreated, setLastCreated] = useState<{ code: string; url: string } | null>(null);

  // Quick create modal/form
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newWa, setNewWa] = useState('');
  const [newHours, setNewHours] = useState(1);
  const [newNote, setNewNote] = useState('');
  const [creating, setCreating] = useState(false);

  // Change password form (for stored-hash mode)
  const [showChangePass, setShowChangePass] = useState(false);
  const [curPass, setCurPass] = useState('');
  const [nextPass, setNextPass] = useState('');
  const [nextPassConfirm, setNextPassConfirm] = useState('');
  const [changingPass, setChangingPass] = useState(false);
  const [passChangeMsg, setPassChangeMsg] = useState<string | null>(null);

  const makeCustomerUrl = (room: Pick<AdminRoomSummary, 'id' | 'accessKey'>): string => {
    const cleanBase = (baseUrl.trim() || window.location.origin).replace(/\/+$/, '');
    const params = new URLSearchParams({ chat: room.id, key: room.accessKey });
    return `${cleanBase}/?${params.toString()}`;
  };

  useEffect(() => {
    let active = true;
    const checkStatus = async () => {
      try {
        const res = await fetch('/api/admin/status', {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        const data = await res.json();
        if (!active) return;
        setNeedsSetup(Boolean(data.needsSetup));
        setUsesEnvPasscode(Boolean(data.usesEnvPasscode));
        if (token && !data.authenticated) {
          onTokenChange(null);
        }
      } catch {
        if (active) setAuthError('Gagal memeriksa status admin.');
      } finally {
        if (active) setAuthLoading(false);
      }
    };
    void checkStatus();
    return () => {
      active = false;
    };
  }, [token, onTokenChange]);

  // Live SSE sync of admin rooms
  useEffect(() => {
    if (!token) return;
    const controller = new AbortController();

    subscribeSse({
      url: '/api/admin/stream',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
      onStatusChange: (status) => {
        setStreamStatus(status);
        if (status === 'unauthorized') {
          onTokenChange(null);
        }
      },
      onEvent: ({ event, data }) => {
        try {
          const parsed = JSON.parse(data);
          if (event === 'sync' && Array.isArray(parsed.rooms)) {
            setRooms(parsed.rooms);
          } else if (event === 'room:created' && parsed?.id) {
            setRooms((prev) => {
              if (prev.some((r) => r.id === parsed.id)) return prev;
              return [parsed as AdminRoomSummary, ...prev];
            });
          } else if (event === 'room:updated' && parsed?.id) {
            setRooms((prev) => {
              const exists = prev.some((r) => r.id === parsed.id);
              if (!exists) return [parsed as AdminRoomSummary, ...prev];
              return prev.map((r) => (r.id === parsed.id ? (parsed as AdminRoomSummary) : r));
            });
          } else if (event === 'room:deleted' && parsed?.id) {
            setRooms((prev) => prev.filter((r) => r.id !== parsed.id));
          }
        } catch {
          // ignore malformed event
        }
      },
    });

    return () => {
      controller.abort();
    };
  }, [token, onTokenChange]);

  const showNotice = (msg: string) => {
    setActionMsg(msg);
    setTimeout(() => {
      setActionMsg((cur) => (cur === msg ? null : cur));
    }, 2600);
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (needsSetup && passcode !== passcodeConfirm) {
      setAuthError('Konfirmasi password tidak sama.');
      return;
    }
    setAuthSubmitting(true);
    try {
      const endpoint = needsSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data?.needsSetup) setNeedsSetup(true);
        setAuthError(data?.error || 'Gagal masuk.');
        return;
      }
      setPasscode('');
      setPasscodeConfirm('');
      setNeedsSetup(false);
      onTokenChange(data.token);
    } catch {
      setAuthError('Tidak dapat terhubung ke server.');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    if (token) {
      try {
        await fetch('/api/admin/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // ignore
      }
    }
    setRooms([]);
    onTokenChange(null);
  };

  const handleUpdateStatus = async (room: AdminRoomSummary, status: RoomStatus) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/rooms/${room.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (res.ok && data.room) {
        setRooms((prev) => prev.map((r) => (r.id === room.id ? data.room : r)));
      }
    } catch {
      showNotice('Gagal memperbarui status.');
    }
  };

  const handleActivateAndCopy = async (room: AdminRoomSummary) => {
    if (!token) return;
    if (room.status === 'waiting') {
      await handleUpdateStatus(room, 'active');
    }
    const url = makeCustomerUrl(room);
    setLastCreated({ code: room.code, url });
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(room.id);
      setTimeout(() => setCopiedId((cur) => (cur === room.id ? null : cur)), 2000);
      showNotice(`Link ruang ${room.code} disalin & siap dikirim.`);
    } catch {
      showNotice(`Link ruang ${room.code} siap disalin dari kotak di bawah.`);
    }
  };

  const handleCopyWaText = async (room: AdminRoomSummary) => {
    if (room.status === 'waiting') {
      await handleUpdateStatus(room, 'active');
    }
    const url = makeCustomerUrl(room);
    const msg = [
      `Halo ${room.customerName}, terima kasih sudah menghubungi TemanBeres.`,
      `Ini link khusus ruang chat privat Temani Curhat kamu (kode ${room.code}, ${room.durationHours} jam):`,
      url,
      '',
      'Silakan klik link di atas saat siap mulai bercerita ya. Link ini privat hanya untuk kamu.',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      showNotice('Pesan WhatsApp + link disalin. Tinggal tempel di chat WA.');
    } catch {
      showNotice('Salin link secara manual dari kotak link di kartu.');
    }
  };

  const buildWaReplyHref = (room: AdminRoomSummary): string | null => {
    const phone = normalizeWaPhone(room.customerWa);
    if (!phone) return null;
    const url = makeCustomerUrl(room);
    const msg = [
      `Halo ${room.customerName}, terima kasih sudah memesan Temani Curhat di TemanBeres.`,
      `Ini link khusus ruang chat privat kamu (kode ${room.code}, ${room.durationHours} jam):`,
      url,
      '',
      'Silakan klik link di atas saat siap mulai bercerita ya. Link ini privat hanya untuk kamu.',
    ].join('\n');
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const handleDeleteRoom = async (roomId: string) => {
    if (!token) return;
    try {
      const res = await fetch(`/api/admin/rooms/${roomId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setRooms((prev) => prev.filter((r) => r.id !== roomId));
        setConfirmDeleteId(null);
        showNotice('Ruang chat dihapus.');
      }
    } catch {
      showNotice('Gagal menghapus ruang chat.');
    }
  };

  const handleQuickCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setCreating(true);
    try {
      const res = await fetch('/api/admin/rooms', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          customerName: newName.trim() || 'Teman Curhat',
          customerWa: newWa.trim(),
          durationHours: Math.max(1, newHours),
          note: newNote.trim(),
        }),
      });
      const data = await res.json();
      if (res.ok && data.room) {
        const created: AdminRoomSummary = data.room;
        setRooms((prev) => (prev.some((r) => r.id === created.id) ? prev : [created, ...prev]));
        setNewName('');
        setNewWa('');
        setNewHours(1);
        setNewNote('');
        setShowCreate(false);
        const url = makeCustomerUrl(created);
        setLastCreated({ code: created.code, url });
        try {
          await navigator.clipboard.writeText(url);
          showNotice(`Ruang ${created.code} dibuat & link langsung disalin.`);
        } catch {
          showNotice(`Ruang ${created.code} berhasil dibuat.`);
        }
      }
    } catch {
      showNotice('Gagal membuat ruang baru.');
    } finally {
      setCreating(false);
    }
  };

  const handleChangePasscode = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setPassChangeMsg(null);
    if (nextPass !== nextPassConfirm) {
      setPassChangeMsg('Konfirmasi password baru tidak sama.');
      return;
    }
    setChangingPass(true);
    try {
      const res = await fetch('/api/admin/change-passcode', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ currentPasscode: curPass, newPasscode: nextPass }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPassChangeMsg(data?.error || 'Gagal mengganti password.');
        return;
      }
      setCurPass('');
      setNextPass('');
      setNextPassConfirm('');
      setShowChangePass(false);
      showNotice('Password admin berhasil diperbarui.');
    } catch {
      setPassChangeMsg('Tidak dapat terhubung ke server.');
    } finally {
      setChangingPass(false);
    }
  };

  const counts = useMemo(() => {
    return {
      all: rooms.length,
      waiting: rooms.filter((r) => r.status === 'waiting').length,
      active: rooms.filter((r) => r.status === 'active').length,
      closed: rooms.filter((r) => r.status === 'closed').length,
    };
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    if (filter === 'all') return rooms;
    return rooms.filter((r) => r.status === filter);
  }, [rooms, filter]);

  return (
    <div className="min-h-screen bg-[var(--tb-bg)] text-[var(--tb-ink)]">
      {/* Header */}
      <header className="sticky top-0 z-20 border-b border-[var(--tb-line)] bg-[var(--tb-box)]/95 backdrop-blur-sm">
        <div className="mx-auto max-w-4xl px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Kembali ke beranda"
              className="w-9 h-9 rounded-full grid place-items-center text-[var(--tb-ink)] hover:bg-[var(--tb-bg)] cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="font-display text-lg font-bold truncate">Ruang Curhat Admin</h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Ganti tema"
              className="w-9 h-9 rounded-full border border-[var(--tb-line)] grid place-items-center text-[var(--tb-ink)] hover:bg-[var(--tb-bg)] cursor-pointer"
            >
              {isDark ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            {token && !usesEnvPasscode && (
              <button
                type="button"
                onClick={() => {
                  setPassChangeMsg(null);
                  setShowChangePass((v) => !v);
                }}
                aria-label="Ubah password"
                title="Ubah password admin"
                className="w-9 h-9 rounded-full border border-[var(--tb-line)] grid place-items-center text-[var(--tb-ink)] hover:bg-[var(--tb-bg)] cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
              </button>
            )}
            {token && (
              <button
                type="button"
                onClick={handleLogout}
                className="h-9 px-3 rounded-lg border border-[var(--tb-line)] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-[var(--tb-bg)] cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Keluar</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-6">
        {authLoading ? (
          <div className="rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-8 text-center text-sm text-[var(--tb-mute)]">
            Memeriksa akses admin...
          </div>
        ) : !token ? (
          <div className="max-w-md mx-auto mt-6 rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-6 shadow-sm">
            <div className="w-11 h-11 rounded-xl bg-[var(--tb-soft)] text-[var(--tb-brand)] grid place-items-center mb-4">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="font-display text-xl font-bold">
              {needsSetup ? 'Atur password admin pertama kali' : 'Masuk panel admin'}
            </h2>
            <p className="mt-1.5 text-sm text-[var(--tb-mute)]">
              {needsSetup
                ? 'Buat password untuk mengamankan daftar pesanan Temani Curhat dan generator link chat privat Anda.'
                : usesEnvPasscode
                  ? 'Masukkan password sesuai nilai TEMANBERES_ADMIN_PASSCODE di pengaturan Secrets aplikasi Anda.'
                  : 'Masukkan password admin untuk mengelola pesanan dan mengirim link khusus chat.'}
            </p>

            <form onSubmit={handleAuthSubmit} className="mt-5 space-y-3.5">
              <label className="block text-sm font-semibold">
                Password admin
                <input
                  type="password"
                  required
                  minLength={4}
                  autoFocus
                  value={passcode}
                  onChange={(e) => setPasscode(e.target.value)}
                  className="mt-1.5 block w-full h-11 px-3.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-[var(--tb-ink)] text-sm font-normal"
                />
              </label>

              {needsSetup && (
                <label className="block text-sm font-semibold">
                  Ulangi password
                  <input
                    type="password"
                    required
                    minLength={4}
                    value={passcodeConfirm}
                    onChange={(e) => setPasscodeConfirm(e.target.value)}
                    className="mt-1.5 block w-full h-11 px-3.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-[var(--tb-ink)] text-sm font-normal"
                  />
                </label>
              )}

              {authError && (
                <p role="alert" className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                  {authError}
                </p>
              )}

              <button
                type="submit"
                disabled={authSubmitting}
                className="w-full h-11 rounded-xl bg-[var(--tb-brand)] text-white font-bold text-sm hover:opacity-95 transition-opacity cursor-pointer disabled:opacity-60"
              >
                {authSubmitting
                  ? 'Memproses...'
                  : needsSetup
                    ? 'Simpan password & masuk'
                    : 'Masuk'}
              </button>
            </form>
          </div>
        ) : (
          <>
            {/* Top actions row */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <p className="text-sm text-[var(--tb-mute)]">
                  Aktifkan pesanan yang masuk dari WhatsApp, salin link privatnya, lalu kirim ke pelanggan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="h-10 px-4 rounded-xl bg-[var(--tb-brand)] text-white text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95 transition-opacity whitespace-nowrap shrink-0"
              >
                <Plus className="w-4 h-4" />
                <span>Buat link cepat</span>
              </button>
            </div>

            {showChangePass && !usesEnvPasscode && (
              <form
                onSubmit={handleChangePasscode}
                className="mb-5 rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 sm:p-5 shadow-sm"
              >
                <h2 className="font-display text-base font-bold mb-3">Ubah password admin</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block text-xs font-semibold">
                    Password lama
                    <input
                      type="password"
                      required
                      value={curPass}
                      onChange={(e) => setCurPass(e.target.value)}
                      className="mt-1 block w-full h-10 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold">
                    Password baru
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={nextPass}
                      onChange={(e) => setNextPass(e.target.value)}
                      className="mt-1 block w-full h-10 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold">
                    Ulangi password baru
                    <input
                      type="password"
                      required
                      minLength={4}
                      value={nextPassConfirm}
                      onChange={(e) => setNextPassConfirm(e.target.value)}
                      className="mt-1 block w-full h-10 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-sm font-normal"
                    />
                  </label>
                </div>
                {passChangeMsg && (
                  <p role="alert" className="mt-2.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
                    {passChangeMsg}
                  </p>
                )}
                <div className="mt-3.5 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowChangePass(false)}
                    className="h-9 px-4 rounded-xl border border-[var(--tb-line)] text-xs font-semibold cursor-pointer hover:bg-[var(--tb-bg)]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={changingPass}
                    className="h-9 px-4 rounded-xl bg-[var(--tb-brand)] text-white text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-60"
                  >
                    {changingPass ? 'Menyimpan...' : 'Simpan password'}
                  </button>
                </div>
              </form>
            )}

            {actionMsg && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-[var(--tb-brand)]/40 bg-[var(--tb-soft)] px-4 py-2.5 text-sm font-semibold text-[var(--tb-ink)]"
              >
                {actionMsg}
              </div>
            )}

            {/* Highlighted newly generated customer link */}
            {lastCreated && (
              <div className="mb-4 rounded-2xl border border-[var(--tb-brand)]/50 bg-[var(--tb-box)] p-4 shadow-sm">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-bold text-[var(--tb-brand)]">
                    Link khusus pelanggan ({lastCreated.code})
                  </span>
                  <button
                    type="button"
                    onClick={() => setLastCreated(null)}
                    className="text-xs text-[var(--tb-mute)] hover:text-[var(--tb-ink)] cursor-pointer"
                  >
                    Tutup
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={lastCreated.url}
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 h-9 px-3 rounded-lg border border-[var(--tb-line)] bg-[var(--tb-bg)] text-xs font-mono text-[var(--tb-ink)] min-w-0"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(lastCreated.url);
                        showNotice(`Link ${lastCreated.code} berhasil disalin.`);
                      } catch {
                        // ignore
                      }
                    }}
                    className="h-9 px-3 rounded-lg bg-[var(--tb-brand)] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Salin</span>
                  </button>
                </div>
              </div>
            )}

            {/* Editable base domain for shared links */}
            <div className="mb-4 rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] px-4 py-3">
              <label className="block text-xs font-semibold text-[var(--tb-mute)]">
                Alamat link untuk pelanggan (ubah ke URL publik/Publish saat dikirim ke pelanggan)
                <input
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="mt-1.5 block w-full h-9 px-3 rounded-lg border border-[var(--tb-line)] bg-[var(--tb-bg)] text-xs font-mono font-normal text-[var(--tb-ink)]"
                />
              </label>
              {baseUrl.includes('ais-dev-') && (
                <p className="mt-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                  Catatan: Link dengan <code>ais-dev-</code> hanya untuk pratinjau Anda. Untuk dikirim ke pelanggan, gunakan URL aplikasi yang sudah di-Publish/Shared.
                </p>
              )}
            </div>

            {/* Quick create drawer */}
            {showCreate && (
              <form
                onSubmit={handleQuickCreate}
                className="mb-5 rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 sm:p-5 shadow-sm"
              >
                <h2 className="font-display text-base font-bold mb-3">
                  Buat ruang chat privat baru
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block text-xs font-semibold">
                    Nama pelanggan
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="Contoh: Dina"
                      className="mt-1 block w-full h-10 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-sm font-normal"
                    />
                  </label>
                  <label className="block text-xs font-semibold">
                    Nomor WA (opsional)
                    <input
                      type="tel"
                      value={newWa}
                      onChange={(e) => setNewWa(e.target.value)}
                      placeholder="0812..."
                      className="mt-1 block w-full h-10 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-sm font-normal tabular-nums"
                    />
                  </label>
                  <label className="block text-xs font-semibold">
                    Durasi (jam)
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={newHours}
                      onChange={(e) => setNewHours(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                      className="mt-1 block w-full h-10 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-sm font-normal tabular-nums"
                    />
                  </label>
                </div>
                <label className="block text-xs font-semibold mt-3">
                  Catatan (opsional)
                  <input
                    type="text"
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    placeholder="Contoh: Sesi malam ini"
                    className="mt-1 block w-full h-10 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] text-sm font-normal"
                  />
                </label>
                <div className="mt-4 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
                    className="h-9 px-4 rounded-xl border border-[var(--tb-line)] text-xs font-semibold cursor-pointer hover:bg-[var(--tb-bg)]"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={creating}
                    className="h-9 px-4 rounded-xl bg-[var(--tb-brand)] text-white text-xs font-bold cursor-pointer hover:opacity-95 disabled:opacity-60"
                  >
                    {creating ? 'Membuat...' : 'Buat & salin link'}
                  </button>
                </div>
              </form>
            )}

            {/* Filter segmented tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--tb-box)] border border-[var(--tb-line)]">
                {(
                  [
                    ['all', `Semua (${counts.all})`],
                    ['waiting', `Menunggu (${counts.waiting})`],
                    ['active', `Aktif (${counts.active})`],
                    ['closed', `Selesai (${counts.closed})`],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      filter === key
                        ? 'bg-[var(--tb-brand)] text-white'
                        : 'text-[var(--tb-mute)] hover:text-[var(--tb-ink)]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {streamStatus === 'reconnecting' && (
                <span className="text-xs text-[var(--tb-mute)]">Menyambung ulang...</span>
              )}
            </div>

            {/* Room list */}
            {filteredRooms.length === 0 ? (
              <div className="rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-10 text-center">
                <p className="font-display font-bold text-base">Belum ada ruang chat</p>
                <p className="mt-1 text-sm text-[var(--tb-mute)]">
                  Pesanan Temani Curhat dari halaman utama akan muncul di sini secara otomatis, atau klik "Buat link cepat".
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {filteredRooms.map((room) => {
                  const waReplyHref = buildWaReplyHref(room);
                  return (
                    <article
                      key={room.id}
                      className="rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 sm:p-5 shadow-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                            <h3 className="font-display text-base font-bold text-[var(--tb-ink)]">
                              {room.customerName}
                            </h3>
                            <span className="font-mono text-xs font-semibold text-[var(--tb-mute)] tabular-nums">
                              {room.code}
                            </span>
                            {room.unreadForAdmin > 0 && (
                              <span className="text-xs font-bold text-[#c2410c] dark:text-[#ffb399] tabular-nums">
                                · {room.unreadForAdmin} pesan baru
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--tb-mute)] tabular-nums">
                            <span
                              className={`font-bold ${
                                room.status === 'active'
                                  ? 'text-[var(--tb-brand)]'
                                  : room.status === 'waiting'
                                    ? 'text-amber-700 dark:text-amber-300'
                                    : 'text-[var(--tb-mute)]'
                              }`}
                            >
                              {STATUS_LABEL[room.status]}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span>{room.durationHours} jam ({formatRupiah(room.estimatedCost)})</span>
                            <span aria-hidden="true">·</span>
                            <span>
                              {formatDateId(room.scheduleDate)}, {room.scheduleTime}
                            </span>
                            {room.mode === 'in_person' && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>Ketemu langsung</span>
                              </>
                            )}
                            {room.presence.customer && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-semibold text-[var(--tb-brand)]">Sedang membuka chat</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {confirmDeleteId === room.id ? (
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleDeleteRoom(room.id)}
                                className="h-8 px-2.5 rounded-lg bg-rose-600 text-white text-xs font-bold cursor-pointer"
                              >
                                Hapus
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-8 px-2.5 rounded-lg border border-[var(--tb-line)] text-xs font-semibold cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label="Hapus ruang"
                              onClick={() => setConfirmDeleteId(room.id)}
                              className="w-8 h-8 rounded-lg grid place-items-center text-[var(--tb-mute)] hover:text-rose-600 hover:bg-[var(--tb-bg)] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {(room.customerWa || room.note) && (
                        <div className="mt-2.5 text-xs text-[var(--tb-mute)] space-y-0.5">
                          {room.customerWa && <div className="tabular-nums">WA: {room.customerWa}</div>}
                          {room.note && <div>Catatan: {room.note}</div>}
                        </div>
                      )}

                      {room.lastMessage && (
                        <div className="mt-2.5 rounded-xl bg-[var(--tb-bg)] px-3 py-2 text-xs text-[var(--tb-ink)] truncate">
                          <span className="font-semibold text-[var(--tb-mute)]">
                            {room.lastMessage.sender === 'admin' ? 'Admin: ' : `${room.customerName}: `}
                          </span>
                          {room.lastMessage.text}
                        </div>
                      )}

                      {/* Visible customer private link box */}
                      <div className="mt-3">
                        <label className="block text-[11px] font-semibold text-[var(--tb-mute)] mb-1">
                          Link khusus pelanggan
                        </label>
                        <input
                          type="text"
                          readOnly
                          value={makeCustomerUrl(room)}
                          onFocus={(e) => e.currentTarget.select()}
                          className="w-full h-9 px-3 rounded-lg border border-[var(--tb-line)] bg-[var(--tb-bg)] text-[11px] font-mono text-[var(--tb-ink)]"
                        />
                      </div>

                      {/* Action bar */}
                      <div className="mt-3.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleActivateAndCopy(room)}
                          className="h-9 px-3.5 rounded-xl border border-[var(--tb-brand)]/40 bg-[var(--tb-soft)] text-[var(--tb-ink)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-90 whitespace-nowrap"
                        >
                          {copiedId === room.id ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                          <span>
                            {room.status === 'waiting'
                              ? 'Aktifkan & salin link'
                              : copiedId === room.id
                                ? 'Link disalin'
                                : 'Salin link'}
                          </span>
                        </button>

                        {waReplyHref ? (
                          <a
                            href={waReplyHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => {
                              if (room.status === 'waiting') {
                                void handleUpdateStatus(room, 'active');
                              }
                            }}
                            className="h-9 px-3.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap"
                            style={{ backgroundColor: '#25D366', color: '#062612' }}
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Kirim link ke WA</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCopyWaText(room)}
                            className="h-9 px-3.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:bg-[var(--tb-bg)] whitespace-nowrap"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin teks WA</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenRoomAsAdmin(room.id)}
                          className="h-9 px-3.5 rounded-xl bg-[var(--tb-brand)] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer hover:opacity-95 whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>Buka chat ({room.messageCount})</span>
                        </button>

                        {room.status === 'active' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(room, 'closed')}
                            className="h-9 px-3 rounded-xl border border-[var(--tb-line)] text-xs font-semibold text-[var(--tb-mute)] hover:text-[var(--tb-ink)] hover:bg-[var(--tb-bg)] cursor-pointer whitespace-nowrap"
                          >
                            Tandai selesai
                          </button>
                        )}
                        {room.status === 'closed' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(room, 'active')}
                            className="h-9 px-3 rounded-xl border border-[var(--tb-line)] text-xs font-semibold text-[var(--tb-brand)] hover:bg-[var(--tb-bg)] cursor-pointer whitespace-nowrap"
                          >
                            Buka kembali
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
