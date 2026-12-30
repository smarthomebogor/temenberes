import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type RoomStatus = 'waiting' | 'active' | 'closed';
type SenderRole = 'admin' | 'customer';
type CurhatMode = 'online' | 'in_person';

interface ChatMessage {
  id: string;
  sender: SenderRole;
  text: string;
  createdAt: string;
}

interface StoredRoom {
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
  unreadForAdmin: number;
  messages: ChatMessage[];
}

interface StoreSchema {
  adminPasscodeHash: string | null;
  rooms: StoredRoom[];
}

interface AdminSession {
  token: string;
  createdAt: number;
  expiresAt: number;
}

interface StreamClient {
  id: string;
  res: Response;
  role: SenderRole;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(__dirname, '.data');
const STORE_PATH = path.resolve(DATA_DIR, 'temanberes-store.json');
const CURHAT_RATE_PER_HOUR = 30000;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ROOMS_SAVED = 200;
const MAX_MESSAGES_PER_ROOM = 1000;

// In-memory state synced atomically to disk so rooms survive restarts when disk persists
let store: StoreSchema = {
  adminPasscodeHash: null,
  rooms: [],
};

const adminSessions = new Map<string, AdminSession>();
const roomStreams = new Map<string, Set<StreamClient>>();
const adminStreams = new Set<Response>();
const bookingRateLimits = new Map<string, number[]>();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function loadStore() {
  try {
    ensureDataDir();
    if (!fs.existsSync(STORE_PATH)) return;
    const raw = fs.readFileSync(STORE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreSchema>;
    if (typeof parsed.adminPasscodeHash === 'string' || parsed.adminPasscodeHash === null) {
      store.adminPasscodeHash = parsed.adminPasscodeHash ?? null;
    }
    if (Array.isArray(parsed.rooms)) {
      store.rooms = parsed.rooms.filter(
        (r): r is StoredRoom =>
          Boolean(r && typeof r.id === 'string' && typeof r.accessKey === 'string' && Array.isArray(r.messages))
      );
    }
  } catch (err) {
    console.error('Failed to load store file:', err);
  }
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePersist(immediate = false) {
  const writeNow = () => {
    persistTimer = null;
    try {
      ensureDataDir();
      const tmpPath = path.resolve(DATA_DIR, `.store-${process.pid}-${Date.now()}.tmp`);
      if (!tmpPath.startsWith(DATA_DIR + path.sep)) return;
      fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
      fs.renameSync(tmpPath, STORE_PATH);
    } catch (err) {
      console.error('Failed to persist store file:', err);
    }
  };
  if (immediate) {
    if (persistTimer) clearTimeout(persistTimer);
    writeNow();
    return;
  }
  if (persistTimer) return;
  persistTimer = setTimeout(writeNow, 150);
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPasscodeHash(passcode: string, storedHash: string): boolean {
  const [salt, expectedHex] = storedHash.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function safeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function getEnvAdminPasscode(): string {
  const raw = (process.env.TEMANBERES_ADMIN_PASSCODE || '').trim().replace(/^["']|["']$/g, '').trim();
  if (!raw) return '';
  if (raw.toUpperCase() === 'TEMANBERES_ADMIN_PASSCODE') return '';
  if (/^(MY_|YOUR_|<|PLACEHOLDER|CHANGE_?ME|SECRET_?HERE|TODO)/i.test(raw)) return '';
  return raw;
}

function isAdminAuthConfigured(): boolean {
  return Boolean(getEnvAdminPasscode() || store.adminPasscodeHash);
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

function getValidAdminSession(req: Request): AdminSession | null {
  const token = extractBearerToken(req);
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (Date.now() > session.expiresAt) {
    adminSessions.delete(token);
    return null;
  }
  return session;
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const session = getValidAdminSession(req);
  if (!session) {
    res.status(401).json({ error: 'Silakan masuk sebagai admin terlebih dahulu.' });
    return;
  }
  next();
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function generateBookingCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(4);
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `CB-${suffix}`;
}

function getRoomPresence(roomId: string): { admin: boolean; customer: boolean } {
  const clients = roomStreams.get(roomId);
  if (!clients || clients.size === 0) return { admin: false, customer: false };
  let admin = false;
  let customer = false;
  for (const c of clients) {
    if (c.role === 'admin') admin = true;
    if (c.role === 'customer') customer = true;
  }
  return { admin, customer };
}

function toAdminSummary(room: StoredRoom) {
  return {
    id: room.id,
    code: room.code,
    accessKey: room.accessKey,
    customerName: room.customerName,
    customerWa: room.customerWa,
    city: room.city,
    address: room.address,
    note: room.note,
    durationHours: room.durationHours,
    estimatedCost: room.estimatedCost,
    scheduleDate: room.scheduleDate,
    scheduleTime: room.scheduleTime,
    mode: room.mode,
    status: room.status,
    createdAt: room.createdAt,
    activatedAt: room.activatedAt,
    startedAt: room.startedAt,
    closedAt: room.closedAt,
    messageCount: room.messages.length,
    lastMessage: room.messages.length > 0 ? room.messages[room.messages.length - 1] : null,
    unreadForAdmin: room.unreadForAdmin,
    presence: getRoomPresence(room.id),
  };
}

function toRoomPayload(room: StoredRoom, includeAccessKey: boolean) {
  return {
    id: room.id,
    code: room.code,
    ...(includeAccessKey ? { accessKey: room.accessKey } : {}),
    customerName: room.customerName,
    customerWa: room.customerWa,
    city: room.city,
    address: room.address,
    note: room.note,
    durationHours: room.durationHours,
    estimatedCost: room.estimatedCost,
    scheduleDate: room.scheduleDate,
    scheduleTime: room.scheduleTime,
    mode: room.mode,
    status: room.status,
    createdAt: room.createdAt,
    activatedAt: room.activatedAt,
    startedAt: room.startedAt,
    closedAt: room.closedAt,
    messages: room.messages,
    presence: getRoomPresence(room.id),
  };
}

function sendSseEvent(res: Response, event: string, data: unknown) {
  try {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  } catch {
    // Broken pipe cleaned up on close event
  }
}

function broadcastRoom(roomId: string, event: string, data: unknown) {
  const clients = roomStreams.get(roomId);
  if (!clients) return;
  for (const client of clients) {
    sendSseEvent(client.res, event, data);
  }
}

function broadcastAdmin(event: string, data: unknown) {
  for (const res of adminStreams) {
    sendSseEvent(res, event, data);
  }
}

function resolveRoomAuth(req: Request, room: StoredRoom): SenderRole | null {
  if (getValidAdminSession(req)) return 'admin';
  const providedKey = typeof req.headers['x-room-key'] === 'string' ? req.headers['x-room-key'].trim() : '';
  if (providedKey && safeStringEqual(providedKey, room.accessKey)) {
    return 'customer';
  }
  return null;
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const windowMs = 10 * 60 * 1000;
  const recent = (bookingRateLimits.get(ip) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 30) {
    bookingRateLimits.set(ip, recent);
    return true;
  }
  recent.push(now);
  bookingRateLimits.set(ip, recent);
  return false;
}

function trimOldRooms() {
  if (store.rooms.length <= MAX_ROOMS_SAVED) return;
  const sorted = [...store.rooms].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  store.rooms = sorted.slice(0, MAX_ROOMS_SAVED);
}

loadStore();

// Periodically prune expired admin sessions
setInterval(() => {
  const now = Date.now();
  for (const [token, session] of adminSessions.entries()) {
    if (now > session.expiresAt) adminSessions.delete(token);
  }
}, 15 * 60 * 1000);

// SSE heartbeat keep-alive
setInterval(() => {
  for (const res of adminStreams) {
    try {
      res.write(': ping\n\n');
    } catch {
      adminStreams.delete(res);
    }
  }
  for (const [roomId, clients] of roomStreams.entries()) {
    for (const c of clients) {
      try {
        c.res.write(': ping\n\n');
      } catch {
        clients.delete(c);
      }
    }
    if (clients.size === 0) roomStreams.delete(roomId);
  }
}, 20000);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '100kb' }));

  // --- Admin Auth Endpoints ---
  app.get('/api/admin/status', (req, res) => {
    const envSet = Boolean(getEnvAdminPasscode());
    const hasHash = Boolean(store.adminPasscodeHash);
    const authenticated = Boolean(getValidAdminSession(req));
    res.json({
      needsSetup: !envSet && !hasHash,
      usesEnvPasscode: envSet,
      authenticated,
    });
  });

  app.post('/api/admin/setup', (req, res) => {
    if (isAdminAuthConfigured()) {
      res.status(409).json({ error: 'Password admin sudah diatur sebelumnya.' });
      return;
    }
    const passcode = cleanText(req.body?.passcode, 128);
    if (passcode.length < 4) {
      res.status(400).json({ error: 'Password minimal 4 karakter.' });
      return;
    }
    store.adminPasscodeHash = hashPasscode(passcode);
    schedulePersist(true);

    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    adminSessions.set(token, { token, createdAt: now, expiresAt: now + SESSION_TTL_MS });
    res.status(201).json({ token, authenticated: true });
  });

  app.post('/api/admin/login', (req, res) => {
    if (!isAdminAuthConfigured()) {
      res.status(409).json({ error: 'Password admin belum diatur.', needsSetup: true });
      return;
    }
    const passcode = cleanText(req.body?.passcode, 128);
    if (!passcode) {
      res.status(400).json({ error: 'Masukkan password admin.' });
      return;
    }
    const envPass = getEnvAdminPasscode();
    const valid = envPass
      ? safeStringEqual(passcode, envPass)
      : store.adminPasscodeHash
        ? verifyPasscodeHash(passcode, store.adminPasscodeHash)
        : false;

    if (!valid) {
      res.status(401).json({ error: 'Password admin salah.' });
      return;
    }
    const token = crypto.randomBytes(32).toString('base64url');
    const now = Date.now();
    adminSessions.set(token, { token, createdAt: now, expiresAt: now + SESSION_TTL_MS });
    res.json({ token, authenticated: true });
  });

  app.post('/api/admin/logout', (req, res) => {
    const token = extractBearerToken(req);
    if (token) adminSessions.delete(token);
    res.json({ ok: true });
  });

  app.post('/api/admin/change-passcode', requireAdmin, (req, res) => {
    if (getEnvAdminPasscode()) {
      res.status(409).json({
        error: 'Password dikunci oleh TEMANBERES_ADMIN_PASSCODE di Secrets. Ubah nilainya melalui pengaturan Secrets.',
      });
      return;
    }
    const currentPasscode = cleanText(req.body?.currentPasscode, 128);
    const nextPasscode = cleanText(req.body?.newPasscode, 128);
    if (nextPasscode.length < 4) {
      res.status(400).json({ error: 'Password baru minimal 4 karakter.' });
      return;
    }
    if (!store.adminPasscodeHash || !verifyPasscodeHash(currentPasscode, store.adminPasscodeHash)) {
      res.status(401).json({ error: 'Password lama salah.' });
      return;
    }
    store.adminPasscodeHash = hashPasscode(nextPasscode);
    schedulePersist(true);
    res.json({ ok: true });
  });

  // --- Public Curhat Booking Endpoint ---
  app.post('/api/bookings/curhat', (req, res) => {
    const ip = req.ip || 'unknown';
    if (isRateLimited(ip)) {
      res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
      return;
    }

    const customerName = cleanText(req.body?.customerName, 80);
    if (!customerName) {
      res.status(400).json({ error: 'Nama wajib diisi.' });
      return;
    }
    const rawDuration = Number(req.body?.durationHours);
    const durationHours = Number.isFinite(rawDuration) ? Math.min(12, Math.max(1, Math.round(rawDuration))) : 1;
    const customerWa = cleanText(req.body?.customerWa, 24).replace(/[^\d+\s-]/g, '');
    const city = cleanText(req.body?.city, 80);
    const address = cleanText(req.body?.address, 300);
    const note = cleanText(req.body?.note, 500);
    const scheduleDate = cleanText(req.body?.scheduleDate, 20);
    const scheduleTime = cleanText(req.body?.scheduleTime, 20);
    const mode: CurhatMode = req.body?.mode === 'in_person' ? 'in_person' : 'online';

    const room: StoredRoom = {
      id: crypto.randomBytes(8).toString('base64url'),
      code: generateBookingCode(),
      accessKey: crypto.randomBytes(18).toString('base64url'),
      customerName,
      customerWa,
      city,
      address,
      note,
      durationHours,
      estimatedCost: durationHours * CURHAT_RATE_PER_HOUR,
      scheduleDate,
      scheduleTime,
      mode,
      status: 'waiting',
      createdAt: new Date().toISOString(),
      activatedAt: null,
      startedAt: null,
      closedAt: null,
      unreadForAdmin: 0,
      messages: [],
    };

    store.rooms.unshift(room);
    trimOldRooms();
    schedulePersist(true);

    broadcastAdmin('room:created', toAdminSummary(room));

    res.status(201).json({
      room: toRoomPayload(room, false),
      accessKey: room.accessKey,
    });
  });

  // --- Admin Room Management Endpoints ---
  app.get('/api/admin/rooms', requireAdmin, (_req, res) => {
    const rooms = [...store.rooms]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toAdminSummary);
    res.json({ rooms });
  });

  app.get('/api/admin/stream', requireAdmin, (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    adminStreams.add(res);
    const rooms = [...store.rooms]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(toAdminSummary);
    sendSseEvent(res, 'sync', { rooms });

    req.on('close', () => {
      adminStreams.delete(res);
    });
  });

  app.post('/api/admin/rooms', requireAdmin, (req, res) => {
    const customerName = cleanText(req.body?.customerName, 80) || 'Teman Curhat';
    const rawDuration = Number(req.body?.durationHours);
    const durationHours = Number.isFinite(rawDuration) ? Math.min(12, Math.max(1, Math.round(rawDuration))) : 1;
    const customerWa = cleanText(req.body?.customerWa, 24).replace(/[^\d+\s-]/g, '');
    const note = cleanText(req.body?.note, 500);
    const scheduleDate = cleanText(req.body?.scheduleDate, 20) || new Date().toISOString().slice(0, 10);
    const scheduleTime = cleanText(req.body?.scheduleTime, 20) || 'Sekarang';
    const now = new Date().toISOString();

    const room: StoredRoom = {
      id: crypto.randomBytes(8).toString('base64url'),
      code: generateBookingCode(),
      accessKey: crypto.randomBytes(18).toString('base64url'),
      customerName,
      customerWa,
      city: cleanText(req.body?.city, 80),
      address: '',
      note,
      durationHours,
      estimatedCost: durationHours * CURHAT_RATE_PER_HOUR,
      scheduleDate,
      scheduleTime,
      mode: 'online',
      status: 'active',
      createdAt: now,
      activatedAt: now,
      startedAt: null,
      closedAt: null,
      unreadForAdmin: 0,
      messages: [],
    };

    store.rooms.unshift(room);
    trimOldRooms();
    schedulePersist(true);

    const summary = toAdminSummary(room);
    broadcastAdmin('room:created', summary);
    res.status(201).json({ room: summary });
  });

  app.patch('/api/admin/rooms/:id', requireAdmin, (req, res) => {
    const room = store.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Ruang chat tidak ditemukan.' });
      return;
    }

    const nextStatus = req.body?.status;
    if (nextStatus === 'active' || nextStatus === 'waiting' || nextStatus === 'closed') {
      room.status = nextStatus;
      if (nextStatus === 'active' && !room.activatedAt) {
        room.activatedAt = new Date().toISOString();
      }
      if (nextStatus === 'active') {
        room.closedAt = null;
      }
      if (nextStatus === 'closed') {
        room.closedAt = new Date().toISOString();
      }
    }

    if (req.body?.resetUnread === true) {
      room.unreadForAdmin = 0;
    }

    if (req.body?.durationHours !== undefined) {
      const dur = Number(req.body.durationHours);
      if (Number.isFinite(dur) && dur >= 1 && dur <= 12) {
        room.durationHours = Math.round(dur);
        room.estimatedCost = room.durationHours * CURHAT_RATE_PER_HOUR;
      }
    }

    if (typeof req.body?.note === 'string') {
      room.note = cleanText(req.body.note, 500);
    }

    schedulePersist(true);

    const summary = toAdminSummary(room);
    broadcastAdmin('room:updated', summary);
    broadcastRoom(room.id, 'room:updated', toRoomPayload(room, false));
    res.json({ room: summary });
  });

  app.delete('/api/admin/rooms/:id', requireAdmin, (req, res) => {
    const idx = store.rooms.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Ruang chat tidak ditemukan.' });
      return;
    }
    const [removed] = store.rooms.splice(idx, 1);
    schedulePersist(true);

    broadcastRoom(removed.id, 'room:deleted', { id: removed.id });
    broadcastAdmin('room:deleted', { id: removed.id });
    const clients = roomStreams.get(removed.id);
    if (clients) {
      for (const c of clients) {
        try {
          c.res.end();
        } catch {
          // ignore
        }
      }
      roomStreams.delete(removed.id);
    }
    res.json({ ok: true });
  });

  // --- Shared Room Access Endpoints (Admin Bearer OR Private Room Key) ---
  app.get('/api/rooms/:id', (req, res) => {
    const room = store.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Link ruang chat tidak ditemukan atau sudah dihapus.' });
      return;
    }
    const role = resolveRoomAuth(req, room);
    if (!role) {
      res.status(403).json({ error: 'Akses ditolak. Pastikan Anda membuka link khusus dari admin.' });
      return;
    }
    if (role === 'admin' && room.unreadForAdmin > 0) {
      room.unreadForAdmin = 0;
      schedulePersist();
      broadcastAdmin('room:updated', toAdminSummary(room));
    }
    res.json({
      role,
      room: toRoomPayload(room, role === 'admin'),
    });
  });

  app.get('/api/rooms/:id/stream', (req, res) => {
    const room = store.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Ruang chat tidak ditemukan.' });
      return;
    }
    const role = resolveRoomAuth(req, room);
    if (!role) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    const client: StreamClient = {
      id: crypto.randomUUID(),
      res,
      role,
    };

    let set = roomStreams.get(room.id);
    if (!set) {
      set = new Set();
      roomStreams.set(room.id, set);
    }
    set.add(client);

    if (role === 'admin' && room.unreadForAdmin > 0) {
      room.unreadForAdmin = 0;
      schedulePersist();
      broadcastAdmin('room:updated', toAdminSummary(room));
    }

    sendSseEvent(res, 'sync', {
      role,
      room: toRoomPayload(room, role === 'admin'),
    });

    const presence = getRoomPresence(room.id);
    broadcastRoom(room.id, 'presence', presence);
    broadcastAdmin('room:updated', toAdminSummary(room));

    req.on('close', () => {
      const currentSet = roomStreams.get(room.id);
      if (currentSet) {
        currentSet.delete(client);
        if (currentSet.size === 0) {
          roomStreams.delete(room.id);
        }
      }
      const nextPresence = getRoomPresence(room.id);
      broadcastRoom(room.id, 'presence', nextPresence);
      broadcastAdmin('room:updated', toAdminSummary(room));
    });
  });

  app.post('/api/rooms/:id/messages', (req, res) => {
    const room = store.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Ruang chat tidak ditemukan.' });
      return;
    }
    const role = resolveRoomAuth(req, room);
    if (!role) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }

    if (role === 'customer' && room.status === 'waiting') {
      res.status(409).json({ error: 'Ruang chat belum diaktifkan admin. Tunggu link aktif dari WhatsApp ya.' });
      return;
    }
    if (role === 'customer' && room.status === 'closed') {
      res.status(409).json({ error: 'Sesi curhat ini sudah selesai.' });
      return;
    }

    const text = cleanText(req.body?.text, 2000);
    if (!text) {
      res.status(400).json({ error: 'Pesan tidak boleh kosong.' });
      return;
    }

    const clientMsgId = cleanText(req.body?.clientMsgId, 64);
    if (clientMsgId) {
      const existing = room.messages.find((m) => m.id === clientMsgId);
      if (existing) {
        res.json({ message: existing, roomStatus: room.status });
        return;
      }
    }

    const message: ChatMessage = {
      id: clientMsgId || crypto.randomUUID(),
      sender: role,
      text,
      createdAt: new Date().toISOString(),
    };

    room.messages.push(message);
    if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
      room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
    }

    if (!room.startedAt && room.status === 'active') {
      room.startedAt = message.createdAt;
    }

    if (role === 'customer') {
      const adminOnlineInRoom = getRoomPresence(room.id).admin;
      if (!adminOnlineInRoom) {
        room.unreadForAdmin += 1;
      }
    } else {
      room.unreadForAdmin = 0;
    }

    schedulePersist();

    broadcastRoom(room.id, 'message:created', { message, startedAt: room.startedAt });
    broadcastAdmin('room:updated', toAdminSummary(room));

    res.status(201).json({ message, startedAt: room.startedAt });
  });

  app.post('/api/rooms/:id/typing', (req, res) => {
    const room = store.rooms.find((r) => r.id === req.params.id);
    if (!room) {
      res.status(404).json({ error: 'Ruang chat tidak ditemukan.' });
      return;
    }
    const role = resolveRoomAuth(req, room);
    if (!role) {
      res.status(403).json({ error: 'Akses ditolak.' });
      return;
    }
    const isTyping = Boolean(req.body?.isTyping);
    broadcastRoom(room.id, 'typing', { role, isTyping });
    res.json({ ok: true });
  });

  // --- Standalone GitHub HTML Export ---
  const exportHtmlPath = path.resolve(__dirname, 'public', 'temanberes-github.html');
  const exportLightHtmlPath = path.resolve(__dirname, 'public', 'temanberes-ringan.html');
  const sendExportFile = (filePath: string, res: Response, mode: 'html' | 'text' | 'download') => {
    if (!fs.existsSync(filePath)) {
      res.status(404).send('File export HTML tidak ditemukan.');
      return;
    }
    if (mode === 'text') {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    } else if (mode === 'download') {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="index.html"');
    } else {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
    }
    res.sendFile(filePath);
  };
  app.get('/temanberes-github.html', (_req, res) => sendExportFile(exportHtmlPath, res, 'html'));
  app.get('/temanberes-html.txt', (_req, res) => sendExportFile(exportHtmlPath, res, 'text'));
  app.get('/download/temanberes-index.html', (_req, res) => sendExportFile(exportHtmlPath, res, 'download'));
  app.get('/temanberes-ringan.txt', (_req, res) => sendExportFile(exportLightHtmlPath, res, 'text'));
  app.get('/download/index.html', (_req, res) => sendExportFile(exportLightHtmlPath, res, 'download'));

  // --- Frontend Serving ---
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TemanBeres server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
