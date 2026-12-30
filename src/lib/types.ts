export const WA_NUMBER = '628137000432';
export const TARIF_KM = 5000;
export const TARIF_MIN = 15000;

export interface ServiceItem {
  index: number;
  name: string;
  price: number;
  unit: string;
  minPrice: number;
  sameDay: boolean;
  description: string;
  iconPath: string;
  group: 'today' | 'other' | 'unavailable';
  isCurhat?: boolean;
}

export const CURHAT_SERVICE_INDEX = 10;

export const SERVICES: ServiceItem[] = [
  {
    index: 0,
    name: 'Bersihkan rumah',
    price: 50000,
    unit: 'ruangan',
    minPrice: 0,
    sameDay: true,
    description: 'Sapu, pel, kamar mandi, dapur, dan bersihkan debu di ruangan.',
    iconPath: 'M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6',
    group: 'today',
  },
  {
    index: 1,
    name: 'Bersihkan toren',
    price: 120000,
    unit: 'toren',
    minPrice: 0,
    sameDay: true,
    description: 'Kuras dan sikat toren air sampai bersih dan bebas lumut.',
    iconPath: 'M12 3s7 7.5 7 12a7 7 0 01-14 0c0-4.5 7-12 7-12zM9 15a3 3 0 003 3',
    group: 'today',
  },
  {
    index: 2,
    name: 'Temani ke rumah sakit',
    price: 100000,
    unit: 'kunjungan',
    minPrice: 0,
    sameDay: true,
    description:
      'Dijemput, ditemani daftar dan antre poli, lalu diantar pulang. Belum termasuk biaya obat atau tindakan medis.',
    iconPath: 'M5 21V5h14v16M3 21h18M12 8v6M9 11h6M10 21v-4h4v4',
    group: 'today',
  },
  {
    index: 3,
    name: 'Ojek antar jemput',
    price: TARIF_KM,
    unit: 'km',
    minPrice: TARIF_MIN,
    sameDay: true,
    description: 'Dijemput dan diantar ke tujuan, dibayar per pesanan tanpa langganan.',
    iconPath: 'M5 20a3 3 0 100-6 3 3 0 000 6zM19 20a3 3 0 100-6 3 3 0 000 6zM8 17h7l2-9h-3M6 11h5l2 6',
    group: 'today',
  },
  {
    index: 4,
    name: 'Basmi rayap',
    price: 75000,
    unit: 'ruangan',
    minPrice: 0,
    sameDay: false,
    description: 'Basmi rayap kayu dan tanah di rumah, kusen, dan plafon.',
    iconPath: 'M9 9a3 3 0 016 0v7a3 3 0 01-6 0zM9 11L4 8M9 14H3M9 16l-4 4M15 11l5-3M15 14h6M15 16l4 4M10 6L8 3M14 6l2-3',
    group: 'unavailable',
  },
  {
    index: 5,
    name: 'Cuci motor',
    price: 25000,
    unit: 'motor',
    minPrice: 0,
    sameDay: false,
    description: 'Cuci bersih dan poles bodi motor di rumahmu.',
    iconPath: 'M5 20a3 3 0 100-6 3 3 0 000 6zM19 20a3 3 0 100-6 3 3 0 000 6zM5 17l4-6h6l4 6M9 11H6M15 11l-2-4h3M19 3v4M17 5h4',
    group: 'unavailable',
  },
  {
    index: 6,
    name: 'Cuci mobil',
    price: 55000,
    unit: 'mobil',
    minPrice: 0,
    sameDay: false,
    description: 'Cuci luar dalam, vakum jok dan karpet di rumahmu.',
    iconPath: 'M3 17v-5l3-6h12l3 6v5zM3 12h18M6 17v3M18 17v3M7 14.5h1M16 14.5h1',
    group: 'unavailable',
  },
  {
    index: 7,
    name: 'Stepin motor mogok',
    price: 8000,
    unit: 'km',
    minPrice: 20000,
    sameDay: false,
    description: 'Motor mati di jalan didorong (stepin) ke bengkel atau SPBU terdekat.',
    iconPath: 'M14 6a4 4 0 005 5L10 20a2.8 2.8 0 01-4-4l9-9a4 4 0 00-1-1zM14 6a4 4 0 015-3l-3 3 2 3 3-2',
    group: 'unavailable',
  },
  {
    index: 8,
    name: 'Bantu pindahan, sampai selesai',
    price: 125000,
    unit: 'orang',
    minPrice: 0,
    sameDay: false,
    description: 'Bantu angkat, packing, dan tata barang sampai selesai. Belum termasuk sewa truk atau pikap.',
    iconPath: 'M2 5h12v12H2zM14 9h4l4 4v4h-8M6 20a2 2 0 100-4 2 2 0 000 4zM18 20a2 2 0 100-4 2 2 0 000 4z',
    group: 'other',
  },
  {
    index: 9,
    name: 'Bersih-bersih lainnya',
    price: 0,
    unit: 'kali',
    minPrice: 0,
    sameDay: true,
    description: 'Cuci AC, kanopi, dan kebutuhan lain. Harga ditanyakan dulu.',
    iconPath: 'M10 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM18 14l1 3 3 1-3 1-1 3-1-3-3-1 3-1z',
    group: 'today',
  },
  {
    index: 10,
    name: 'Temani curhat',
    price: 30000,
    unit: 'jam',
    minPrice: 0,
    sameDay: true,
    description:
      'Ditemani ngobrol dan didengarkan tanpa dihakimi. Pesanan masuk ke WhatsApp admin, lalu kamu akan dikirimkan link khusus untuk ruang chat privat. Ini teman cerita, bukan pengganti psikolog. Kalau keadaan darurat, hubungi 112.',
    iconPath:
      'M4 4h16v12H10l-6 4zM12 13s-3-1.8-3-4a1.6 1.6 0 013-.8 1.6 1.6 0 013 .8c0 2.2-3 4-3 4z',
    group: 'today',
    isCurhat: true,
  },
  {
    index: 11,
    name: 'Titip beli dan antre',
    price: 15000,
    unit: 'kali',
    minPrice: 0,
    sameDay: false,
    description: 'Belanja kebutuhan, tebus obat, atau ambil antrean. Harga barang di luar biaya jasa.',
    iconPath: 'M5 8h14l-1 13H6zM9 8V6a3 3 0 016 0v2',
    group: 'other',
  },
  {
    index: 12,
    name: 'Temani lansia',
    price: 35000,
    unit: 'jam',
    minPrice: 0,
    sameDay: true,
    description: 'Menemani ngobrol dan mengingatkan jadwal minum obat di rumah. Tanpa tindakan medis.',
    iconPath: 'M12 7a2 2 0 100-4 2 2 0 000 4zM10 9l-2 6h4l1 6M10 12l5 2M18 13v8',
    group: 'today',
  },
  {
    index: 13,
    name: 'Cuci sofa, kasur, karpet',
    price: 40000,
    unit: 'item',
    minPrice: 0,
    sameDay: true,
    description: 'Sofa, kasur, atau karpet dibersihkan di rumahmu.',
    iconPath: 'M4 12V8a3 3 0 013-3h10a3 3 0 013 3v4M2 12h4v3h12v-3h4v7H2z',
    group: 'today',
  },
  {
    index: 14,
    name: 'Potong rumput dan halaman',
    price: 50000,
    unit: 'kali',
    minPrice: 0,
    sameDay: false,
    description: 'Potong rumput dan rapikan halaman rumah.',
    iconPath: 'M12 21v-9M12 14c-5 0-7-3-7-7 5 0 7 3 7 7zM12 12c0-5 3-8 8-8 0 5-3 8-8 8z',
    group: 'other',
  },
  {
    index: 15,
    name: 'Antar jemput anak sekolah',
    price: 15000,
    unit: 'perjalanan',
    minPrice: 0,
    sameDay: true,
    description: 'Antar jemput anak sekolah dengan izin orang tua atau wali. Sepakati helm anak dan pengendaranya dulu.',
    iconPath: 'M4 9l8-5 8 5-8 5zM7 12v5c3 3 7 3 10 0v-5M20 9v7',
    group: 'today',
  },
  {
    index: 16,
    name: 'Bersihkan selokan dan talang',
    price: 50000,
    unit: 'kali',
    minPrice: 0,
    sameDay: true,
    description: 'Angkat daun dan kotoran dari selokan atau talang air.',
    iconPath: 'M3 7h18M5 7l2 6h10l2-6M9 17v3M15 17v3M12 16v2',
    group: 'today',
  },
];

export const TODAY_INDICES = [0, 1, 2, 3, 9, 10, 12, 13, 15, 16];
export const OTHER_INDICES = [8, 11, 14];
export const UNAVAILABLE_INDICES = [4, 5, 6, 7];

export type RoomStatus = 'waiting' | 'active' | 'closed';
export type SenderRole = 'admin' | 'customer';
export type CurhatMode = 'online' | 'in_person';

export interface ChatMessage {
  id: string;
  sender: SenderRole;
  text: string;
  createdAt: string;
}

export interface RoomPresence {
  admin: boolean;
  customer: boolean;
}

export interface CurhatRoom {
  id: string;
  code: string;
  accessKey?: string;
  customerName: string;
  customerWa: string;
  city: string;
  address: string;
  note: string;
  durationHours: number;
  estimatedCost: number;
  scheduleDate: string;
  scheduleTime: string;
  mode: CurhatMode;
  status: RoomStatus;
  createdAt: string;
  activatedAt: string | null;
  startedAt: string | null;
  closedAt: string | null;
  messages: ChatMessage[];
  presence?: RoomPresence;
}

export interface AdminRoomSummary {
  id: string;
  code: string;
  accessKey: string;
  customerName: string;
  customerWa: string;
  city: string;
  address: string;
  note: string;
  durationHours: number;
  estimatedCost: number;
  scheduleDate: string;
  scheduleTime: string;
  mode: CurhatMode;
  status: RoomStatus;
  createdAt: string;
  activatedAt: string | null;
  startedAt: string | null;
  closedAt: string | null;
  messageCount: number;
  lastMessage: ChatMessage | null;
  unreadForAdmin: number;
  presence: RoomPresence;
}

export function formatRupiah(amount: number): string {
  return 'Rp ' + amount.toLocaleString('id-ID');
}

export function calculateCost(service: ServiceItem, qty: number): string {
  const safeQty = Math.max(1, qty || 1);
  if (!service.price) return 'Dikonfirmasi admin';
  return formatRupiah(Math.max(service.minPrice, service.price * safeQty));
}

export function formatDateId(isoDate: string): string {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}-${m}-${y}`;
}

export function normalizeWaPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return '62' + digits.slice(1);
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('8')) return '62' + digits;
  return digits;
}

export function getDayOffsetIso(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function buildCurhatLink(roomId: string, accessKey: string): string {
  const origin = window.location.origin;
  const params = new URLSearchParams({ chat: roomId, key: accessKey });
  return `${origin}/?${params.toString()}`;
}
