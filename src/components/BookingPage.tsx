import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  ExternalLink,
  MessageCircle,
  Monitor,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import {
  CURHAT_SERVICE_INDEX,
  OTHER_INDICES,
  SERVICES,
  TODAY_INDICES,
  UNAVAILABLE_INDICES,
  WA_NUMBER,
  buildCurhatLink,
  calculateCost,
  formatDateId,
  formatRupiah,
  getDayOffsetIso,
  type CurhatMode,
  type CurhatRoom,
} from '../lib/types';

interface BookingPageProps {
  isDark: boolean;
  onToggleTheme: () => void;
  isPcMode: boolean;
  onToggleLayout: () => void;
  onOpenAdmin: () => void;
  onOpenRoom: (roomId: string, accessKey: string) => void;
}

interface PendingCurhatConfirmation {
  room: CurhatRoom;
  accessKey: string;
  waHref: string;
  chatHref: string;
}

export function BookingPage({
  isDark,
  onToggleTheme,
  isPcMode,
  onToggleLayout,
  onOpenAdmin,
  onOpenRoom,
}: BookingPageProps) {
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [showOther, setShowOther] = useState(false);
  const [qty, setQty] = useState(1);
  const [tgl, setTgl] = useState(() => getDayOffsetIso(0));
  const [jam, setJam] = useState('');
  const [nama, setNama] = useState('');
  const [noWa, setNoWa] = useState('');
  const [kota, setKota] = useState('');
  const [alamat, setAlamat] = useState('');
  const [cat, setCat] = useState('');
  const [curhatMode, setCurhatMode] = useState<CurhatMode>('online');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [curhatConfirmation, setCurhatConfirmation] = useState<PendingCurhatConfirmation | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  const selectedService = selectedIndex !== null ? SERVICES[selectedIndex] : null;
  const isCurhat = selectedService?.index === CURHAT_SERVICE_INDEX;
  const isCurhatOnline = isCurhat && curhatMode === 'online';
  const showNewYearBadge = useMemo(() => new Date() <= new Date(2027, 0, 8), []);

  const minDate = useMemo(() => {
    if (!selectedService) return getDayOffsetIso(0);
    return getDayOffsetIso(selectedService.sameDay ? 0 : 1);
  }, [selectedService]);

  const timeSlots = useMemo(() => {
    const isToday = tgl === getDayOffsetIso(0);
    const currentHour = new Date().getHours();
    return Array.from({ length: 10 }, (_, idx) => {
      const hour = 8 + idx;
      const label = `${hour < 10 ? '0' : ''}${hour}.00 WIB`;
      return {
        hour,
        label,
        disabled: isToday && hour <= currentHour,
      };
    });
  }, [tgl]);

  useEffect(() => {
    if (tgl < minDate) {
      setTgl(minDate);
    }
  }, [minDate, tgl]);

  useEffect(() => {
    const firstEnabled = timeSlots.find((s) => !s.disabled);
    if (!firstEnabled) {
      setTgl(getDayOffsetIso(1));
      return;
    }
    const currentValid = timeSlots.some((s) => s.label === jam && !s.disabled);
    if (!currentValid) {
      setJam(firstEnabled.label);
    }
  }, [timeSlots, jam]);

  const totalLabel = selectedService ? calculateCost(selectedService, qty) : '';

  const handleSelectService = (index: number) => {
    setSelectedIndex(index);
    setSubmitError(null);
  };

  const handleToggleOther = () => {
    const next = !showOther;
    setShowOther(next);
    if (!next && selectedIndex !== null && OTHER_INDICES.includes(selectedIndex)) {
      setSelectedIndex(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedService) return;
    setSubmitError(null);

    if (isCurhat) {
      setSubmitting(true);
      try {
        const res = await fetch('/api/bookings/curhat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            customerName: nama.trim(),
            customerWa: noWa.trim(),
            city: kota.trim() || (isCurhatOnline ? 'Online' : ''),
            address: alamat.trim(),
            note: cat.trim(),
            durationHours: Math.max(1, qty || 1),
            scheduleDate: tgl,
            scheduleTime: jam,
            mode: curhatMode,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setSubmitError(data?.error || 'Gagal membuat sesi Temani Curhat. Coba lagi ya.');
          return;
        }

        const room: CurhatRoom = data.room;
        const accessKey: string = data.accessKey;
        const chatHref = buildCurhatLink(room.id, accessKey);

        const waLines = [
          'Pesanan TemanBeres — Temani Curhat',
          `Kode Sesi: ${room.code}`,
          `Mode: ${curhatMode === 'online' ? 'Chat online (link khusus)' : 'Ketemu langsung'}`,
          `Durasi: ${room.durationHours} jam`,
          `Jadwal: ${formatDateId(tgl)}, ${jam}`,
          `Nama: ${room.customerName}`,
          ...(room.customerWa ? [`WhatsApp: ${room.customerWa}`] : []),
          ...(room.city ? [`Kota: ${room.city}`] : []),
          ...(room.address ? [`Alamat: ${room.address}`] : []),
          `Catatan: ${room.note || '-'}`,
          `Perkiraan biaya: ${formatRupiah(room.estimatedCost)}`,
          'Pembayaran: setelah beres',
          '',
          'Halo admin, mohon kirimkan link khusus ruang chat saya di sini ya.',
        ];
        const waHref = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(waLines.join('\n'))}`;

        setCurhatConfirmation({ room, accessKey, waHref, chatHref });
      } catch {
        setSubmitError('Tidak dapat terhubung ke server. Periksa koneksi internet Anda.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const lines = [
      'Pesanan TemanBeres',
      `Layanan: ${selectedService.name} x ${Math.max(1, qty || 1)} ${selectedService.unit}`,
      `Jadwal: ${formatDateId(tgl)}, ${jam}`,
      `Nama: ${nama.trim()}`,
      `Kota: ${kota.trim()}`,
      `Alamat: ${alamat.trim()}`,
      `Catatan: ${cat.trim() || '-'}`,
      `Perkiraan biaya: ${totalLabel}`,
      'Pembayaran: setelah beres',
    ];
    const waUrl = `https://wa.me/${WA_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
    const link = document.createElement('a');
    link.href = waUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard restriction
    }
  };

  const containerWidth = isPcMode ? 'max-w-[64rem]' : 'max-w-[32rem]';

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="relative overflow-hidden text-center text-white rounded-b-[2.5rem] transition-colors"
        style={{
          background: isDark
            ? 'linear-gradient(170deg,#050b22,#0a3a4a)'
            : 'var(--tb-header)',
          boxShadow: '0 8px 0 var(--tb-header-ring)',
        }}
      >
        {/* Subtle fireworks matching original TemanBeres */}
        <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          <i className="tb-firework right-[12%] top-[22%] text-[#ffc531]" />
          <i className="tb-firework right-[30%] top-[58%] text-[#ff7a8a]" style={{ animationDelay: '.7s' }} />
          <i className="tb-firework right-[42%] top-[14%] text-[#7de3ea]" style={{ animationDelay: '1.2s' }} />
          <i className="tb-firework right-[6%] top-[70%] text-[#7de3ea]" style={{ animationDelay: '1.7s' }} />
          <i className="tb-firework left-[6%] top-[85%] text-[#ff7a8a]" style={{ animationDelay: '.3s' }} />
        </div>

        <div className={`relative z-10 mx-auto px-5 pt-4 pb-11 transition-all ${containerWidth}`}>
          {/* Top bar */}
          <div className="flex items-center justify-between gap-3">
            <span
              className="font-display text-[1.35rem] sm:text-[1.6rem] leading-tight font-bold px-3.5 py-1 border-[2.5px] border-white rounded-xl whitespace-nowrap shrink-0"
              style={{ boxShadow: '5px 5px 0 #ffc531' }}
            >
              TemanBeres
            </span>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onToggleTheme}
                aria-label={isDark ? 'Mode malam, klik untuk siang' : 'Mode siang, klik untuk malam'}
                title="Ganti mode siang atau malam"
                className="w-10 h-10 rounded-full border border-[#ffe6a0]/60 bg-white/10 backdrop-blur-sm grid place-items-center text-[#ffe7a3] hover:bg-white/20 transition-colors cursor-pointer"
              >
                {isDark ? <Moon className="w-[18px] h-[18px]" /> : <Sun className="w-[18px] h-[18px]" />}
              </button>
              <button
                type="button"
                onClick={onToggleLayout}
                aria-label={isPcMode ? 'Tampilan PC, klik untuk HP' : 'Tampilan HP, klik untuk PC'}
                title="Ganti tampilan PC atau HP"
                className="hidden sm:grid w-10 h-10 rounded-full border border-[#ffe6a0]/60 bg-white/10 backdrop-blur-sm place-items-center text-[#ffe7a3] hover:bg-white/20 transition-colors cursor-pointer"
              >
                {isPcMode ? <Monitor className="w-[18px] h-[18px]" /> : <Smartphone className="w-[18px] h-[18px]" />}
              </button>
              <a
                href={`https://wa.me/${WA_NUMBER}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Tanya langsung"
                className="h-10 px-3 sm:px-4 rounded-full border border-[#ffe6a0]/60 bg-white/10 backdrop-blur-sm inline-flex items-center gap-2 text-sm font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
              >
                <MessageCircle className="w-4 h-4 shrink-0" />
                <span className="hidden sm:inline">Tanya langsung</span>
              </a>
            </div>
          </div>

          {/* Trio illustrations */}
          <div className="mt-5 flex justify-center gap-5">
            <figure className="m-0 text-xs font-bold">
              <svg
                viewBox="0 0 48 48"
                aria-hidden="true"
                className={`mx-auto mb-1.5 p-2 rounded-full bg-white/15 fill-none stroke-white stroke-[2.6] stroke-linecap-round stroke-linejoin-round ${
                  isPcMode ? 'w-14 h-14 md:w-[4.4rem] md:h-[4.4rem]' : 'w-14 h-14'
                }`}
                style={{ boxShadow: '0 0 0 2px #fff, 0 0 0 5px rgba(134,211,214,0.45)' }}
              >
                <path d="M19 5l-5 21" />
                <path fill="#fff" strokeWidth="1.5" d="M9 25l12 3-1 5-13-3zM7 31l12 3-4 9-12-4z" />
                <path
                  fill="#fff"
                  strokeWidth="1.5"
                  d="M28 22h10c2 2 3 4 3 7v14H25V29c0-3 1-5 3-7z"
                />
                <path d="M30 21v-7h6v7M28 11h11M28 11l-3 4M39 11v4" />
              </svg>
              <figcaption>Bersih</figcaption>
            </figure>

            <figure className="m-0 text-xs font-bold">
              <svg
                viewBox="0 0 48 48"
                aria-hidden="true"
                className={`mx-auto mb-1.5 p-2 rounded-full bg-white/15 fill-none stroke-white stroke-[2.6] stroke-linecap-round stroke-linejoin-round ${
                  isPcMode ? 'w-14 h-14 md:w-[4.4rem] md:h-[4.4rem]' : 'w-14 h-14'
                }`}
                style={{ boxShadow: '0 0 0 2px #fff, 0 0 0 5px rgba(134,211,214,0.45)' }}
              >
                <circle cx="11" cy="33" r="7" />
                <circle cx="37" cy="33" r="7" />
                <path
                  fill="#fff"
                  strokeWidth="1.5"
                  d="M11 31l5-9H6c6-4 12-3 17 0l6-4h5l-3 5 4 8-4 2-3-6-6 8H17z"
                />
                <path d="M31 17l-2-6h6" />
              </svg>
              <figcaption>Antar</figcaption>
            </figure>

            <figure className="m-0 text-xs font-bold">
              <svg
                viewBox="0 0 48 48"
                aria-hidden="true"
                className={`mx-auto mb-1.5 p-2 rounded-full bg-white/15 fill-none stroke-white stroke-[2.6] stroke-linecap-round stroke-linejoin-round ${
                  isPcMode ? 'w-14 h-14 md:w-[4.4rem] md:h-[4.4rem]' : 'w-14 h-14'
                }`}
                style={{ boxShadow: '0 0 0 2px #fff, 0 0 0 5px rgba(134,211,214,0.45)' }}
              >
                <path d="M7 6v11a8 8 0 0016 0V6M15 25v8a8 8 0 0016 0v-3" />
                <circle cx="31" cy="27" r="3" />
                <path
                  fill="#fff"
                  strokeWidth="1.5"
                  d="M36 23s-10-6-10-12a5.5 5.5 0 0110-3 5.5 5.5 0 0110 3c0 6-10 12-10 12z"
                />
                <path stroke="#067a7e" strokeWidth="2.8" d="M36 9v8M32 13h8" />
              </svg>
              <figcaption>Temani</figcaption>
            </figure>
          </div>

          {showNewYearBadge && (
            <div className="mt-4 inline-flex items-center gap-2 px-4 py-1.5 pl-1.5 rounded-full bg-gradient-to-br from-[#ffe28a] to-[#ffc531] text-[#07112e] text-xs font-bold shadow-lg">
              <svg
                viewBox="0 0 32 32"
                aria-hidden="true"
                className="tb-badge-spin w-6 h-6 p-1 rounded-full bg-[#07233a] fill-[#ffc531] stroke-[#ffe28a] stroke-[2.2] stroke-linecap-round"
              >
                <path transform="rotate(0 16 16)" d="M16 3 V10" />
                <path transform="rotate(45 16 16)" d="M16 6 V10" />
                <path transform="rotate(90 16 16)" d="M16 3 V10" />
                <path transform="rotate(135 16 16)" d="M16 6 V10" />
                <path transform="rotate(180 16 16)" d="M16 3 V10" />
                <path transform="rotate(225 16 16)" d="M16 6 V10" />
                <path transform="rotate(270 16 16)" d="M16 3 V10" />
                <path transform="rotate(315 16 16)" d="M16 6 V10" />
                <circle cx="16" cy="16" r="2.5" />
              </svg>
              <span>Selamat Tahun Baru 2027</span>
            </div>
          )}

          <h1
            className={`font-display font-bold leading-tight mt-3 text-balance ${
              isPcMode ? 'text-[1.75rem] md:text-[2.45rem]' : 'text-[1.7rem]'
            }`}
          >
            Ada teman, urusan beres.
          </h1>
          <p className="mt-1.5 text-[0.95rem] opacity-90 max-w-xl mx-auto">
            Dari rumah, toren, antar jemput, menemani ke rumah sakit, sampai teman curhat privat. Pilih saja, kami bantu.
          </p>
        </div>
      </header>

      <main className={`relative z-20 mx-auto w-full px-4 -mt-7 flex-1 transition-all ${containerWidth}`}>
        <form
          onSubmit={handleSubmit}
          className={isPcMode ? 'md:grid md:grid-cols-[1.25fr_1fr] md:gap-x-5 md:items-start' : ''}
        >
          {/* Trust strip */}
          <section
            className={`rounded-[22px] border border-[var(--tb-line)] bg-[var(--tb-box)] px-4 py-3.5 mb-3 shadow-sm ${
              isPcMode ? 'md:col-span-2' : ''
            }`}
          >
            <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs sm:text-sm font-semibold text-[var(--tb-ink)]">
              <span>Bayar setelah beres</span>
              <span aria-hidden="true" className="text-[var(--tb-mute)]">·</span>
              <span>Harga jelas di awal</span>
              <span aria-hidden="true" className="text-[var(--tb-mute)]">·</span>
              <span>Pesan dengan mudah</span>
            </div>
          </section>

          {/* Service Area */}
          <section
            className={`rounded-[22px] border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 mb-3 shadow-sm ${
              isPcMode ? 'md:col-span-2' : ''
            }`}
          >
            <h2 className="font-display text-base font-bold mb-2.5 text-[var(--tb-ink)]">Area layanan</h2>
            <div className={`grid gap-2 grid-cols-4 ${isPcMode ? 'md:grid-cols-[2fr_repeat(4,1fr)]' : ''}`}>
              <div
                className={`col-span-4 flex items-center gap-2.5 px-3 py-2 rounded-xl text-white ${
                  isPcMode ? 'md:col-span-1' : ''
                }`}
                style={{ background: 'linear-gradient(135deg,#078f93,#05666a)' }}
              >
                <span className="tb-pin-pulse relative w-7 h-7 rounded-full bg-white grid place-items-center shrink-0">
                  <svg viewBox="0 0 24 24" className="w-4 h-4 fill-[#078f93]" aria-hidden="true">
                    <path
                      d="M12 2a8 8 0 00-8 8c0 6 8 12 8 12s8-6 8-12a8 8 0 00-8-8zm0 11a3 3 0 110-6 3 3 0 010 6z"
                      fillRule="evenodd"
                    />
                  </svg>
                </span>
                <b className="flex-1 text-left text-sm whitespace-nowrap">Kota &amp; Kab. Bogor</b>
                <span className="text-[11px] font-bold text-[#ffe28a] whitespace-nowrap">Tersedia</span>
              </div>
              {['Jakarta', 'Depok', 'Tangerang', 'Bekasi'].map((city) => (
                <div
                  key={city}
                  className="text-center px-1 py-2 rounded-xl bg-[var(--tb-bg)] text-[var(--tb-mute)] text-xs font-semibold"
                >
                  <div>{city}</div>
                  <div className="text-[10px] font-normal mt-0.5">Belum</div>
                </div>
              ))}
            </div>
          </section>

          {/* Step 1: Services */}
          <section className="rounded-[22px] border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 sm:p-5 mb-3 shadow-sm">
            <h2 className="font-display text-lg font-bold mb-3.5 flex items-center gap-2.5 text-[var(--tb-ink)]">
              <span className="inline-grid place-items-center w-7 h-7 rounded-full bg-[var(--tb-brand)] text-[var(--tb-box)] text-sm font-bold shrink-0">
                1
              </span>
              Butuh bantuan apa?
            </h2>

            <h3 className="text-xs font-bold text-[var(--tb-mute)] mb-2">Bisa hari ini</h3>
            <div className="grid grid-cols-2 gap-3">
              {TODAY_INDICES.map((idx) => {
                const s = SERVICES[idx];
                const isSelected = selectedIndex === s.index;
                return (
                  <button
                    key={s.index}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => handleSelectService(s.index)}
                    className={`relative text-center rounded-[18px] px-2.5 py-4 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-2 border-[var(--tb-brand)] bg-[var(--tb-soft)] shadow-md'
                        : 'border border-[var(--tb-line)] bg-[var(--tb-box)] hover:-translate-y-0.5 hover:border-[var(--tb-brand)] shadow-sm'
                    }`}
                  >
                    {isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#ffc531] text-[#07363a] grid place-items-center"
                      >
                        <Check className="w-3.5 h-3.5 stroke-[3]" />
                      </span>
                    )}
                    <span
                      className={`mx-auto mb-2.5 w-[3.25rem] h-[3.25rem] rounded-full grid place-items-center text-white transition-colors ${
                        isSelected ? 'bg-[#05666a]' : 'bg-[#067a7e]'
                      }`}
                      style={{ boxShadow: '0 0 0 4px #a8e0e2' }}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        className="w-6 h-6 fill-none stroke-current stroke-[1.8]"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden="true"
                      >
                        <path d={s.iconPath} />
                      </svg>
                    </span>
                    <b className="block text-sm leading-snug text-[var(--tb-ink)]">{s.name}</b>
                    <small className="block mt-1 text-xs text-[var(--tb-mute)] tabular-nums">
                      {s.price ? `Mulai ${formatRupiah(s.price)} / ${s.unit}` : 'Tanya harga'}
                    </small>
                    {s.isCurhat && (
                      <small className="block mt-1 text-[11px] font-semibold text-[var(--tb-brand)]">
                        Link chat privat
                      </small>
                    )}
                  </button>
                );
              })}

              {/* Selected description for "today" group */}
              {selectedService && selectedService.group === 'today' && (
                <div
                  aria-live="polite"
                  className="col-span-2 rounded-xl border border-[var(--tb-brand)]/35 bg-[var(--tb-soft)] p-3.5 text-sm text-[var(--tb-ink)]"
                >
                  <b className="font-display text-[15px]">{selectedService.name}</b>
                  <p className="mt-1 text-[13.5px] leading-relaxed">{selectedService.description}</p>
                  {selectedService.isCurhat && (
                    <p className="mt-2 pt-2 border-t border-[var(--tb-brand)]/20 text-xs font-semibold text-[var(--tb-brand)] flex items-start gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        Alur chat privat: pesanan masuk ke WhatsApp admin dulu, lalu admin mengirimkan link khusus untuk mulai curhat di ruang privat.
                      </span>
                    </p>
                  )}
                </div>
              )}

              {/* Toggle button */}
              <button
                type="button"
                aria-expanded={showOther}
                onClick={handleToggleOther}
                className="col-span-2 flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl border border-dashed border-[var(--tb-brand)] bg-[var(--tb-soft)] text-[var(--tb-ink)] text-sm font-bold cursor-pointer hover:opacity-90 transition-opacity"
              >
                <span>{showOther ? 'Tutup layanan lainnya' : 'Lihat layanan lainnya'}</span>
                {showOther ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showOther && (
                <>
                  <h3 className="col-span-2 text-xs font-bold text-[var(--tb-mute)] mt-1">Layanan lainnya</h3>
                  {OTHER_INDICES.map((idx) => {
                    const s = SERVICES[idx];
                    const isSelected = selectedIndex === s.index;
                    return (
                      <button
                        key={s.index}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => handleSelectService(s.index)}
                        className={`relative text-center rounded-[18px] px-2.5 py-4 transition-all cursor-pointer ${
                          isSelected
                            ? 'border-2 border-[var(--tb-brand)] bg-[var(--tb-soft)] shadow-md'
                            : 'border border-[var(--tb-line)] bg-[var(--tb-box)] hover:-translate-y-0.5 hover:border-[var(--tb-brand)] shadow-sm'
                        }`}
                      >
                        {isSelected && (
                          <span
                            aria-hidden="true"
                            className="absolute top-2 right-2 w-5 h-5 rounded-full bg-[#ffc531] text-[#07363a] grid place-items-center"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[3]" />
                          </span>
                        )}
                        <span
                          className={`mx-auto mb-2.5 w-[3.25rem] h-[3.25rem] rounded-full grid place-items-center text-white transition-colors ${
                            isSelected ? 'bg-[#05666a]' : 'bg-[#067a7e]'
                          }`}
                          style={{ boxShadow: '0 0 0 4px #a8e0e2' }}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="w-6 h-6 fill-none stroke-current stroke-[1.8]"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d={s.iconPath} />
                          </svg>
                        </span>
                        <b className="block text-sm leading-snug text-[var(--tb-ink)]">{s.name}</b>
                        <small className="block mt-1 text-xs text-[var(--tb-mute)] tabular-nums">
                          Mulai {formatRupiah(s.price)} / {s.unit}
                        </small>
                      </button>
                    );
                  })}

                  {selectedService && selectedService.group === 'other' && (
                    <div
                      aria-live="polite"
                      className="col-span-2 rounded-xl border border-[var(--tb-brand)]/35 bg-[var(--tb-soft)] p-3.5 text-sm text-[var(--tb-ink)]"
                    >
                      <b className="font-display text-[15px]">{selectedService.name}</b>
                      <p className="mt-1 text-[13.5px] leading-relaxed">{selectedService.description}</p>
                    </div>
                  )}

                  <h3 className="col-span-2 text-xs font-bold text-[var(--tb-mute)] mt-1">Belum tersedia</h3>
                  {UNAVAILABLE_INDICES.map((idx) => {
                    const s = SERVICES[idx];
                    return (
                      <button
                        key={s.index}
                        type="button"
                        disabled
                        className="text-center rounded-[18px] px-2.5 py-4 border border-[var(--tb-line)] bg-[var(--tb-box)] opacity-50 cursor-not-allowed"
                      >
                        <span
                          className="mx-auto mb-2.5 w-[3.25rem] h-[3.25rem] rounded-full grid place-items-center bg-[#067a7e] text-white"
                          style={{ boxShadow: '0 0 0 4px #a8e0e2' }}
                        >
                          <svg
                            viewBox="0 0 24 24"
                            className="w-6 h-6 fill-none stroke-current stroke-[1.8]"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                          >
                            <path d={s.iconPath} />
                          </svg>
                        </span>
                        <b className="block text-sm leading-snug text-[var(--tb-ink)]">{s.name}</b>
                        <small className="block mt-1 text-xs text-[var(--tb-mute)]">Belum tersedia</small>
                      </button>
                    );
                  })}
                </>
              )}
            </div>
          </section>

          {/* Right column: Steps 2, 3, FAQ */}
          <div>
            {/* Step 2 */}
            <section className="rounded-[22px] border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 sm:p-5 mb-3 shadow-sm">
              <h2 className="font-display text-lg font-bold mb-3.5 flex items-center gap-2.5 text-[var(--tb-ink)]">
                <span className="inline-grid place-items-center w-7 h-7 rounded-full bg-[var(--tb-brand)] text-[var(--tb-box)] text-sm font-bold shrink-0">
                  2
                </span>
                Jadwalnya kapan?
              </h2>

              {isCurhat && (
                <div className="mb-3.5">
                  <span className="block text-sm font-semibold mb-1.5 text-[var(--tb-ink)]">Pilih cara curhat</span>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--tb-bg)] border border-[var(--tb-line)]">
                    <button
                      type="button"
                      onClick={() => setCurhatMode('online')}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        curhatMode === 'online'
                          ? 'bg-[var(--tb-brand)] text-white shadow-sm'
                          : 'text-[var(--tb-mute)] hover:text-[var(--tb-ink)]'
                      }`}
                    >
                      Chat online (link)
                    </button>
                    <button
                      type="button"
                      onClick={() => setCurhatMode('in_person')}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        curhatMode === 'in_person'
                          ? 'bg-[var(--tb-brand)] text-white shadow-sm'
                          : 'text-[var(--tb-mute)] hover:text-[var(--tb-ink)]'
                      }`}
                    >
                      Ketemu langsung
                    </button>
                  </div>
                </div>
              )}

              <label htmlFor="qty" className="block text-sm font-semibold mb-1.5 text-[var(--tb-ink)]">
                {selectedService ? `Jumlah (${selectedService.unit})` : 'Jumlah'}
              </label>
              <div className="flex gap-2 mb-3.5">
                <button
                  type="button"
                  aria-label="Kurangi"
                  onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                  className="w-12 h-11 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-soft)] text-[var(--tb-ink)] text-xl font-bold cursor-pointer hover:opacity-85 transition-opacity"
                >
                  −
                </button>
                <input
                  id="qty"
                  type="number"
                  min={1}
                  max={isCurhat ? 12 : undefined}
                  value={qty}
                  required
                  onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
                  className="flex-1 h-11 text-center rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] font-semibold tabular-nums"
                />
                <button
                  type="button"
                  aria-label="Tambah"
                  onClick={() => setQty((prev) => (isCurhat ? Math.min(12, prev + 1) : prev + 1))}
                  className="w-12 h-11 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-soft)] text-[var(--tb-ink)] text-xl font-bold cursor-pointer hover:opacity-85 transition-opacity"
                >
                  +
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <label className="block text-sm font-semibold text-[var(--tb-ink)]">
                  Tanggal
                  <input
                    id="tgl"
                    type="date"
                    min={minDate}
                    value={tgl}
                    required
                    onChange={(e) => setTgl(e.target.value)}
                    className="mt-1.5 block w-full h-11 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] text-sm font-normal"
                  />
                </label>
                <label className="block text-sm font-semibold text-[var(--tb-ink)]">
                  Jam
                  <select
                    id="jam"
                    value={jam}
                    onChange={(e) => setJam(e.target.value)}
                    className="mt-1.5 block w-full h-11 px-3 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] text-sm font-normal"
                  >
                    {timeSlots.map((slot) => (
                      <option key={slot.label} value={slot.label} disabled={slot.disabled}>
                        {slot.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </section>

            {/* Step 3 */}
            <section className="rounded-[22px] border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 sm:p-5 mb-3 shadow-sm">
              <h2 className="font-display text-lg font-bold mb-3.5 flex items-center gap-2.5 text-[var(--tb-ink)]">
                <span className="inline-grid place-items-center w-7 h-7 rounded-full bg-[var(--tb-brand)] text-[var(--tb-box)] text-sm font-bold shrink-0">
                  3
                </span>
                Data kamu
              </h2>

              <label className="block text-sm font-semibold mb-3 text-[var(--tb-ink)]">
                {isCurhat ? 'Nama atau nama panggilan' : 'Nama'}
                <input
                  id="nama"
                  type="text"
                  autoComplete="name"
                  required
                  value={nama}
                  onChange={(e) => setNama(e.target.value)}
                  placeholder={isCurhat ? 'Boleh nama samaran agar lebih nyaman' : ''}
                  className="mt-1.5 block w-full h-11 px-3.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] text-sm font-normal"
                />
              </label>

              {isCurhat && (
                <label className="block text-sm font-semibold mb-3 text-[var(--tb-ink)]">
                  Nomor WhatsApp kamu
                  <input
                    id="noWa"
                    type="tel"
                    autoComplete="tel"
                    required
                    value={noWa}
                    onChange={(e) => setNoWa(e.target.value)}
                    placeholder="Contoh: 081234567890 (untuk terima link chat)"
                    className="mt-1.5 block w-full h-11 px-3.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] text-sm font-normal tabular-nums"
                  />
                </label>
              )}

              <label className="block text-sm font-semibold mb-3 text-[var(--tb-ink)]">
                {isCurhatOnline ? 'Kota atau kabupaten (boleh kosong)' : 'Kota atau kabupaten'}
                <input
                  id="kota"
                  type="text"
                  autoComplete="address-level2"
                  required={!isCurhatOnline}
                  value={kota}
                  onChange={(e) => setKota(e.target.value)}
                  placeholder="Contoh: Kota Bogor"
                  className="mt-1.5 block w-full h-11 px-3.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] text-sm font-normal"
                />
              </label>

              <label className="block text-sm font-semibold mb-3 text-[var(--tb-ink)]">
                {isCurhatOnline ? 'Alamat (tidak perlu untuk chat online)' : 'Alamat'}
                <textarea
                  id="alamat"
                  rows={2}
                  required={!isCurhatOnline}
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  placeholder={
                    isCurhatOnline
                      ? 'Kosongkan saja kalau memilih chat online'
                      : 'Jalan, nomor rumah, patokan'
                  }
                  className="mt-1.5 block w-full px-3.5 py-2.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] text-sm font-normal resize-none"
                />
              </label>

              <label className="block text-sm font-semibold text-[var(--tb-ink)]">
                Catatan (boleh kosong)
                <textarea
                  id="cat"
                  rows={2}
                  value={cat}
                  onChange={(e) => setCat(e.target.value)}
                  placeholder={
                    isCurhat
                      ? 'Topik ringan atau hal yang ingin ditemani ngobrol'
                      : 'Misalnya tujuan antar atau nama rumah sakit'
                  }
                  className="mt-1.5 block w-full px-3.5 py-2.5 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] text-sm font-normal resize-none"
                />
              </label>

              {submitError && (
                <p role="alert" className="mt-3 text-sm font-semibold text-rose-600 dark:text-rose-400">
                  {submitError}
                </p>
              )}
            </section>

            {/* FAQ */}
            <section className="rounded-[22px] border border-[var(--tb-line)] bg-[var(--tb-box)] p-4 sm:p-5 mb-4 shadow-sm">
              <h2 className="font-display text-lg font-bold mb-2 text-[var(--tb-ink)]">Sering ditanyakan</h2>
              <details className="border-t border-[var(--tb-line)] py-2.5">
                <summary className="font-semibold text-sm cursor-pointer text-[var(--tb-ink)]">
                  Bagaimana cara kerja chat khusus Temani Curhat?
                </summary>
                <p className="mt-1.5 text-sm text-[var(--tb-mute)]">
                  Saat kamu memesan Temani Curhat, detail pesanan akan masuk ke WhatsApp admin terlebih dahulu. Setelah jadwal dikonfirmasi, admin akan mengirimkan link khusus ruang chat privat yang hanya bisa dibuka oleh kamu.
                </p>
              </details>
              <details className="border-t border-[var(--tb-line)] py-2.5">
                <summary className="font-semibold text-sm cursor-pointer text-[var(--tb-ink)]">
                  Kapan saya membayar?
                </summary>
                <p className="mt-1.5 text-sm text-[var(--tb-mute)]">
                  Setelah pekerjaan atau sesi selesai. Tidak ada uang muka.
                </p>
              </details>
              <details className="border-t border-[var(--tb-line)] py-2.5">
                <summary className="font-semibold text-sm cursor-pointer text-[var(--tb-ink)]">
                  Apa yang terjadi setelah saya memesan?
                </summary>
                <p className="mt-1.5 text-sm text-[var(--tb-mute)]">
                  Detail pesananmu muncul di chat WhatsApp. Tekan Kirim, lalu tunggu konfirmasi jadwal dari kami.
                </p>
              </details>
              <details className="border-t border-[var(--tb-line)] py-2.5">
                <summary className="font-semibold text-sm cursor-pointer text-[var(--tb-ink)]">
                  Apakah harga bisa berubah?
                </summary>
                <p className="mt-1.5 text-sm text-[var(--tb-mute)]">
                  Angka di halaman ini perkiraan. Harga akhir disepakati langsung sebelum pekerjaan dimulai.
                </p>
              </details>
            </section>
          </div>

          {/* Sticky checkout bar (compact <= 15% mobile height) */}
          {selectedService && (
            <div
              className={`sticky bottom-0 z-30 flex items-center justify-between gap-4 bg-[var(--tb-box)] border-t border-[var(--tb-line)] rounded-t-2xl px-4 py-3 shadow-[0_-6px_20px_rgba(10,47,60,0.08)] ${
                isPcMode ? 'md:col-span-2' : ''
              }`}
              style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
            >
              <div className="min-w-0">
                <small className="block text-xs text-[var(--tb-mute)] truncate">
                  {isCurhat ? 'Temani curhat · Perkiraan' : 'Perkiraan biaya'}
                </small>
                <span className="font-display text-xl font-bold text-[var(--tb-ink)] tabular-nums">
                  {totalLabel}
                </span>
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-3 rounded-xl font-bold text-sm sm:text-base whitespace-nowrap shrink-0 cursor-pointer transition-transform active:scale-[0.98] disabled:opacity-60"
                style={{
                  backgroundColor: 'var(--tb-cta)',
                  color: 'var(--tb-cta-ink)',
                  boxShadow: '0 6px 16px rgba(255,122,102,0.4)',
                }}
              >
                {submitting
                  ? 'Menyiapkan...'
                  : isCurhat
                    ? 'Pesan via WA'
                    : 'Pesan sekarang'}
              </button>
            </div>
          )}
        </form>
      </main>

      <footer className="text-center text-sm text-[var(--tb-mute)] px-4 pt-6 pb-8">
        <div>
          Ada pertanyaan?{' '}
          <a
            href={`https://wa.me/${WA_NUMBER}`}
            target="_blank"
            rel="noopener noreferrer"
            className="font-bold text-[var(--tb-brand)] hover:underline"
          >
            Tanyakan langsung
          </a>
        </div>
        <div className="mt-2 flex items-center justify-center gap-3 text-xs">
          <span>TemanBeres</span>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={onOpenAdmin}
            className="font-semibold text-[var(--tb-mute)] hover:text-[var(--tb-brand)] hover:underline cursor-pointer"
          >
            Admin Ruang Curhat
          </button>
        </div>
      </footer>

      {/* Confirmation modal for Temani Curhat orders */}
      {curhatConfirmation && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="curhat-confirm-title"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[#071820]/60 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-2xl border border-[var(--tb-line)] bg-[var(--tb-box)] text-[var(--tb-ink)] p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="curhat-confirm-title" className="font-display text-xl font-bold">
                  Pesanan Temani Curhat siap dikirim
                </h2>
                <p className="mt-1 text-sm text-[var(--tb-mute)]">
                  Kirim detail pesanan ke WhatsApp admin dulu, lalu admin akan membalas dengan link khusus ruang chat kamu.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setCurhatConfirmation(null)}
                className="w-9 h-9 rounded-full grid place-items-center text-[var(--tb-mute)] hover:bg-[var(--tb-bg)] cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-bg)] p-3.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--tb-mute)]">Kode sesi</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-base tracking-wide tabular-nums">
                    {curhatConfirmation.room.code}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyCode(curhatConfirmation.room.code)}
                    aria-label="Salin kode sesi"
                    className="p-1.5 rounded-lg hover:bg-[var(--tb-box)] text-[var(--tb-brand)] cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-[var(--tb-line)] flex items-center justify-between text-xs text-[var(--tb-mute)]">
                <span>
                  {curhatConfirmation.room.durationHours} jam · {formatDateId(curhatConfirmation.room.scheduleDate)},{' '}
                  {curhatConfirmation.room.scheduleTime}
                </span>
                <span className="font-bold text-[var(--tb-ink)] tabular-nums">
                  {formatRupiah(curhatConfirmation.room.estimatedCost)}
                </span>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2.5">
              <a
                href={curhatConfirmation.waHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-12 rounded-xl font-bold text-sm inline-flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                style={{
                  backgroundColor: '#25D366',
                  color: '#062612',
                }}
              >
                <MessageCircle className="w-5 h-5" />
                <span>Kirim ke WhatsApp Admin</span>
                <ExternalLink className="w-4 h-4" />
              </a>

              <button
                type="button"
                onClick={() => {
                  const { room, accessKey } = curhatConfirmation;
                  setCurhatConfirmation(null);
                  onOpenRoom(room.id, accessKey);
                }}
                className="w-full h-11 rounded-xl border border-[var(--tb-line)] bg-[var(--tb-soft)] text-[var(--tb-ink)] font-semibold text-sm hover:opacity-90 transition-opacity cursor-pointer"
              >
                Buka halaman tunggu ruang chat
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
