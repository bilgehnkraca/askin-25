'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');

const ROOT = __dirname;
const CONFIG_PATH = path.join(ROOT, 'config.json');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ASSETS_DIR = path.join(ROOT, 'assets');
const DATA_DIR = path.join(ROOT, 'data');
const ANSWERS_JSON = path.join(DATA_DIR, 'answers.json');
const ANSWERS_CSV = path.join(DATA_DIR, 'answers.csv');
const SECRET_PATH = path.join(DATA_DIR, '.session-secret');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(ASSETS_DIR, 'photos'), { recursive: true });
fs.mkdirSync(path.join(ASSETS_DIR, 'videos'), { recursive: true });
fs.mkdirSync(path.join(ASSETS_DIR, 'audio'), { recursive: true });

const PHOTO_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.heic', '.avif']);
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.webm', '.m4v']);
const AUDIO_EXTS = new Set(['.mp3', '.m4a', '.wav', '.ogg', '.aac', '.flac']);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.heic': 'image/heic',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

const TR_MONTHS = [
  'Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran',
  'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'
];

// Persist HMAC secret across restarts inside data/
function loadSecret() {
  try {
    if (fs.existsSync(SECRET_PATH)) {
      const existing = fs.readFileSync(SECRET_PATH, 'utf8').trim();
      if (existing.length >= 32) return existing;
    }
  } catch {
    // fall through
  }
  const secret = crypto.randomBytes(32).toString('hex');
  try {
    fs.writeFileSync(SECRET_PATH, secret, { mode: 0o600 });
  } catch {
    // ignore
  }
  return secret;
}

const SESSION_SECRET = loadSecret();

let cachedConfig = null;
let cachedConfigMtime = 0;

function getConfig() {
  try {
    const stat = fs.statSync(CONFIG_PATH);
    if (!cachedConfig || stat.mtimeMs !== cachedConfigMtime) {
      cachedConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      cachedConfigMtime = stat.mtimeMs;
    }
  } catch (err) {
    console.error('config.json okunamadı:', err.message);
    if (!cachedConfig) throw err;
  }
  return cachedConfig;
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(payloadObj) {
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  return `${payload}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('base64url');
  if (!safeEqual(sig, expected)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const cookies = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    cookies[key] = decodeURIComponent(val);
  }
  return cookies;
}

function isSecureRequest(req) {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim() === 'https') return true;
  return Boolean(req.socket && req.socket.encrypted);
}

function makeCookieHeader(name, value, req, maxAgeSec = 60 * 60 * 48) {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSec}`
  ];
  if (isSecureRequest(req)) parts.push('Secure');
  return parts.join('; ');
}

function clearCookieHeader(name, req) {
  return makeCookieHeader(name, '', req, 0);
}

function normalizeText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/[.,!?;:"'’“”]+$/g, '')
    .replace(/^[.,!?;:"'’“”]+/g, '')
    .toLocaleLowerCase('tr-TR');
}

function foldTurkish(value) {
  return normalizeText(value)
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u');
}

function normalizeDateToken(value) {
  return String(value || '').trim().replace(/[.\-/\s]+/g, '');
}

function answersMatch(input, expectedList) {
  const normInput = normalizeText(input);
  const foldInput = foldTurkish(input);
  const dateInput = normalizeDateToken(input);
  if (!normInput) return false;

  for (const raw of expectedList || []) {
    const normExp = normalizeText(raw);
    const foldExp = foldTurkish(raw);
    if (normInput === normExp || foldInput === foldExp) return true;
    // Also match numeric date formats cleanly (e.g. 12/10/2025 vs 12.10.2025)
    if (/^\d{8}$/.test(dateInput) && dateInput === normalizeDateToken(raw)) return true;
  }
  return false;
}

function hasPreviewAccess(req, config) {
  const cookies = parseCookies(req);
  const previewCookie = verifyToken(cookies.a25_preview);
  if (previewCookie && previewCookie.role === 'preview') return true;
  const adminCookie = verifyToken(cookies.a25_admin);
  if (adminCookie && adminCookie.role === 'admin') return true;
  return Boolean(config.previewMode);
}

function isAdminAuthenticated(req, config) {
  const headerKey = req.headers['x-admin-key'];
  if (typeof headerKey === 'string' && safeEqual(headerKey, config.adminKey)) return true;
  const cookies = parseCookies(req);
  const adminCookie = verifyToken(cookies.a25_admin);
  return Boolean(adminCookie && adminCookie.role === 'admin');
}

function isUnlocked(req) {
  const cookies = parseCookies(req);
  const session = verifyToken(cookies.a25_session);
  return Boolean(session && session.unlocked === true);
}

function getWindowStatus(config, previewAllowed) {
  const now = Date.now();
  const startMs = Date.parse(config.window.start);
  const endMs = Date.parse(config.window.end);

  let realStatus = 'live';
  if (now < startMs) realStatus = 'waiting';
  else if (now > endMs) realStatus = 'expired';

  return {
    status: previewAllowed ? 'live' : realStatus,
    realStatus,
    preview: Boolean(previewAllowed && realStatus !== 'live'),
    serverTime: new Date(now).toISOString(),
    start: config.window.start,
    end: config.window.end
  };
}

// Parse optional date from filename for chronological sorting and display
function extractDateMeta(filename, mtimeMs, mediaDatesMap) {
  const override = mediaDatesMap && mediaDatesMap[filename];
  if (override && typeof override === 'string') {
    const parsed = parseLooseDate(override);
    return {
      sortMs: parsed ? parsed.ms : mtimeMs,
      displayDate: parsed ? formatTrDate(parsed.y, parsed.m, parsed.d) : override,
      hasExplicitDate: true
    };
  }

  const parsed = parseLooseDate(filename);
  if (parsed) {
    return {
      sortMs: parsed.ms,
      displayDate: formatTrDate(parsed.y, parsed.m, parsed.d),
      hasExplicitDate: true
    };
  }

  return {
    sortMs: mtimeMs,
    displayDate: '',
    hasExplicitDate: false
  };
}

function parseLooseDate(text) {
  const s = String(text || '');
  // YYYY-MM-DD, YYYY.MM.DD, YYYY_MM_DD, YYYY:MM:DD
  let m = s.match(/(?<!\d)(20\d{2})[-_./:](\d{1,2})[-_./:](\d{1,2})(?!\d)/);
  if (m) return validateDateParts(Number(m[1]), Number(m[2]), Number(m[3]));
  // YYYYMMDD
  m = s.match(/(?<!\d)(20\d{2})(\d{2})(\d{2})(?!\d)/);
  if (m) return validateDateParts(Number(m[1]), Number(m[2]), Number(m[3]));
  // DD-MM-YYYY, DD.MM.YYYY, DD_MM_YYYY, DD:MM:YYYY
  m = s.match(/(?<!\d)(\d{1,2})[-_./:](\d{1,2})[-_./:](\d{4})(?!\d)/);
  if (m && /^20\d{2}$/.test(m[3])) return validateDateParts(Number(m[3]), Number(m[2]), Number(m[1]));
  return null;
}

function validateDateParts(y, m, d) {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return { y, m, d, ms: dt.getTime() };
}

function formatTrDate(y, m, d) {
  return `${d} ${TR_MONTHS[m - 1]} ${y}`;
}

function cleanAudioTitle(filename, titlesMap) {
  if (titlesMap && titlesMap[filename]) return titlesMap[filename];
  const base = path.basename(filename, path.extname(filename));
  return base
    .replace(/^\d+[\s._-]+/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Şarkı';
}

function scanMediaDir(subdir, exts) {
  const dir = path.join(ASSETS_DIR, subdir);
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const results = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const name = entry.name;
    if (name.startsWith('.') || name.startsWith('._')) continue;
    const ext = path.extname(name).toLowerCase();
    if (!exts.has(ext)) continue;
    const full = path.join(dir, name);
    const stat = fs.statSync(full);
    results.push({ name, ext, mtimeMs: stat.mtimeMs, size: stat.size });
  }
  return results;
}

function buildMediaPayload(config) {
  const photos = scanMediaDir('photos', PHOTO_EXTS).map((f) => {
    const meta = extractDateMeta(f.name, f.mtimeMs, config.mediaDates);
    return {
      kind: 'photo',
      filename: f.name,
      url: `/api/media/photos/${encodeURIComponent(f.name)}`,
      sortMs: meta.sortMs,
      displayDate: meta.displayDate,
      hasExplicitDate: meta.hasExplicitDate
    };
  });

  const videos = scanMediaDir('videos', VIDEO_EXTS).map((f) => {
    const meta = extractDateMeta(f.name, f.mtimeMs, config.mediaDates);
    return {
      kind: 'video',
      filename: f.name,
      url: `/api/media/videos/${encodeURIComponent(f.name)}`,
      sortMs: meta.sortMs,
      displayDate: meta.displayDate,
      hasExplicitDate: meta.hasExplicitDate
    };
  });

  const timeline = [...photos, ...videos].sort((a, b) => {
    if (a.sortMs !== b.sortMs) return a.sortMs - b.sortMs;
    return a.filename.localeCompare(b.filename, 'tr-TR', { numeric: true });
  });

  const tracks = scanMediaDir('audio', AUDIO_EXTS)
    .sort((a, b) => a.name.localeCompare(b.name, 'tr-TR', { numeric: true }))
    .map((f, idx) => ({
      id: idx + 1,
      filename: f.name,
      title: cleanAudioTitle(f.name, config.audio && config.audio.titles),
      url: `/api/media/audio/${encodeURIComponent(f.name)}`
    }));

  // If no media files have been added yet, provide tasteful Polaroid placeholders
  const isPlaceholder = timeline.length === 0;
  const items = isPlaceholder
    ? [
        { kind: 'placeholder-photo', displayDate: '12 Ekim 2025', slotLabel: 'assets/photos', ratio: 'portrait', index: 1 },
        { kind: 'placeholder-photo', displayDate: 'Kasım 2025', slotLabel: 'assets/photos', ratio: 'square', index: 2 },
        { kind: 'placeholder-video', displayDate: 'Aralık 2025', slotLabel: 'assets/videos', ratio: 'portrait', index: 3 },
        { kind: 'placeholder-photo', displayDate: '2026', slotLabel: 'assets/photos', ratio: 'landscape', index: 4 },
        { kind: 'placeholder-photo', displayDate: '2026', slotLabel: 'assets/photos', ratio: 'portrait', index: 5 },
        { kind: 'placeholder-video', displayDate: '2026', slotLabel: 'assets/videos', ratio: 'portrait', index: 6 }
      ]
    : timeline;

  return {
    items,
    tracks,
    counts: {
      photos: photos.length,
      videos: videos.length,
      audio: tracks.length
    },
    isPlaceholder
  };
}

// Answer storage (JSON + Excel-friendly UTF-8 BOM CSV)
function loadStore() {
  try {
    if (!fs.existsSync(ANSWERS_JSON)) {
      return { attempts: [], latestByQuestion: {} };
    }
    const data = JSON.parse(fs.readFileSync(ANSWERS_JSON, 'utf8'));
    return {
      attempts: Array.isArray(data.attempts) ? data.attempts : [],
      latestByQuestion: data.latestByQuestion && typeof data.latestByQuestion === 'object' ? data.latestByQuestion : {}
    };
  } catch {
    return { attempts: [], latestByQuestion: {} };
  }
}

function csvEscape(val) {
  const s = String(val ?? '');
  if (/[",\r\n;]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function saveStore(store) {
  fs.writeFileSync(ANSWERS_JSON, JSON.stringify(store, null, 2), 'utf8');
  const header = ['Zaman', 'Soru No', 'Tür', 'Soru', 'Cevap', 'Durum', 'Önizleme mi'];
  const rows = [header.join(';')];
  for (const a of store.attempts) {
    rows.push([
      csvEscape(a.timestampTr || a.timestamp),
      csvEscape(a.questionId),
      csvEscape(a.type === 'locked' ? 'Kilitli' : 'Serbest'),
      csvEscape(a.prompt),
      csvEscape(a.answer),
      csvEscape(a.correct ? 'Geçildi' : 'Yanlış deneme'),
      csvEscape(a.preview ? 'Evet' : 'Hayır')
    ].join(';'));
  }
  fs.writeFileSync(ANSWERS_CSV, '\uFEFF' + rows.join('\r\n'), 'utf8');
}

function formatIstanbulTimestamp(date = new Date()) {
  try {
    return new Intl.DateTimeFormat('tr-TR', {
      timeZone: 'Europe/Istanbul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

// Compute which questions are currently unlocked based on latestByQuestion
function getUnlockedQuestionIds(config, store) {
  const unlocked = [];
  for (const q of config.questions || []) {
    const rec = store.latestByQuestion[String(q.id)];
    if (rec && rec.passed) unlocked.push(q.id);
  }
  return unlocked;
}

function sendJson(res, statusCode, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  });
  res.end(body);
}

function readJsonBody(req, limitBytes = 32 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limitBytes) {
        reject(new Error('İstek boyutu çok büyük'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Geçersiz JSON'));
      }
    });
    req.on('error', reject);
  });
}

function streamFileWithRange(req, res, filePath, cacheControl = 'private, max-age=3600') {
  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile()) {
      res.writeHead(404);
      res.end('Bulunamadı');
      return;
    }
  } catch {
    res.writeHead(404);
    res.end('Bulunamadı');
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const total = stat.size;
  const range = req.headers.range;

  if (range) {
    const match = range.match(/bytes=(\d*)-(\d*)/);
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }
    const start = match[1] ? parseInt(match[1], 10) : 0;
    const end = match[2] ? Math.min(parseInt(match[2], 10), total - 1) : total - 1;
    if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= total) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }

    res.writeHead(206, {
      'Content-Type': contentType,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff'
    });
    fs.createReadStream(filePath, { start, end }).pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': contentType,
    'Content-Length': total,
    'Accept-Ranges': 'bytes',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff'
  });
  fs.createReadStream(filePath).pipe(res);
}

// Simple in-memory rate limit for unlock/admin attempts
const attemptBuckets = new Map();
function isRateLimited(ip, bucket, max = 30, windowMs = 60_000) {
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const item = attemptBuckets.get(key);
  if (!item || now > item.resetAt) {
    attemptBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return false;
  }
  item.count += 1;
  return item.count > max;
}

function getClientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  if (typeof xf === 'string' && xf.trim()) return xf.split(',')[0].trim();
  return (req.socket && req.socket.remoteAddress) || 'unknown';
}

function getLocalLanIp() {
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) return net.address;
    }
  }
  return 'localhost';
}

const server = http.createServer(async (req, res) => {
  try {
    const config = getConfig();
    const urlObj = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    const pathname = urlObj.pathname;
    const ip = getClientIp(req);

    // Handle ?preview=<adminKey> convenience link
    if (req.method === 'GET' && urlObj.searchParams.has('preview')) {
      const provided = urlObj.searchParams.get('preview') || '';
      if (safeEqual(provided, config.adminKey)) {
        const previewToken = signToken({ role: 'preview', exp: Date.now() + 1000 * 60 * 60 * 12 });
        res.writeHead(302, {
          Location: pathname || '/',
          'Set-Cookie': makeCookieHeader('a25_preview', previewToken, req, 60 * 60 * 12),
          'Cache-Control': 'no-store'
        });
        res.end();
        return;
      }
    }

    const previewAllowed = hasPreviewAccess(req, config);
    const win = getWindowStatus(config, previewAllowed);

    // ---- Public status endpoint ----
    if (req.method === 'GET' && pathname === '/api/status') {
      return sendJson(res, 200, {
        ...win,
        unlocked: isUnlocked(req),
        recipientName: config.recipientName,
        turningAge: config.turningAge,
        passwordHint: config.entryPassword && config.entryPassword.hint ? config.entryPassword.hint : '',
        waitingScreen: config.waitingScreen,
        expiredScreen: config.expiredScreen
      });
    }

    // ---- Password unlock endpoint ----
    if (req.method === 'POST' && pathname === '/api/unlock') {
      if (win.status === 'waiting') {
        return sendJson(res, 403, { ok: false, error: 'Henüz açılma zamanı gelmedi.' });
      }
      if (win.status === 'expired') {
        return sendJson(res, 410, { ok: false, error: 'Bu sayfa artık kapandı.' });
      }
      if (isRateLimited(ip, 'unlock', 25, 60_000)) {
        return sendJson(res, 429, { ok: false, error: 'Biraz bekleyip tekrar dene.' });
      }
      const body = await readJsonBody(req);
      const input = String(body.password || '');
      const matched = answersMatch(input, (config.entryPassword && config.entryPassword.accepted) || []);
      if (!matched) {
        return sendJson(res, 401, {
          ok: false,
          error: 'Tarih uymadı, tekrar dene.',
          hint: (config.entryPassword && config.entryPassword.hint) || ''
        });
      }
      const token = signToken({ unlocked: true, iat: Date.now(), exp: Date.now() + 1000 * 60 * 60 * 48 });
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': makeCookieHeader('a25_session', token, req, 60 * 60 * 48) }
      );
    }

    // ---- Protected experience payload ----
    if (req.method === 'GET' && pathname === '/api/experience') {
      if (win.status === 'waiting') return sendJson(res, 403, { error: 'Henüz açılmadı.' });
      if (win.status === 'expired') return sendJson(res, 410, { error: 'Süresi doldu.' });
      if (!isUnlocked(req)) return sendJson(res, 401, { error: 'Giriş şifresi gerekli.' });

      const media = buildMediaPayload(config);
      const store = loadStore();
      const questions = (config.questions || []).map((q) => {
        const rec = store.latestByQuestion[String(q.id)];
        const visibleRec = rec && (!rec.preview || win.preview) ? rec : null;
        return {
          id: q.id,
          type: q.type === 'locked' ? 'locked' : 'open',
          prompt: q.prompt,
          placeholder: q.placeholder || 'Cevabını buraya yaz...',
          passed: Boolean(visibleRec && visibleRec.passed),
          savedAnswer: visibleRec && visibleRec.passed ? visibleRec.answer : ''
        };
      });

      return sendJson(res, 200, {
        recipientName: config.recipientName,
        senderName: config.senderName,
        turningAge: config.turningAge,
        window: win,
        audioVolume: config.audio && typeof config.audio.volume === 'number' ? config.audio.volume : 0.6,
        closing: config.closing,
        media,
        questions,
        unlockedQuestionIds: getUnlockedQuestionIds(config, store)
      });
    }

    // ---- Submit answer for one of the 10 mini questions ----
    if (req.method === 'POST' && pathname === '/api/answer') {
      if (win.status === 'waiting') return sendJson(res, 403, { ok: false, error: 'Henüz açılmadı.' });
      if (win.status === 'expired') return sendJson(res, 410, { ok: false, error: 'Süresi doldu.' });
      if (!isUnlocked(req)) return sendJson(res, 401, { ok: false, error: 'Önce giriş yapmalısın.' });
      if (isRateLimited(ip, 'answer', 60, 60_000)) {
        return sendJson(res, 429, { ok: false, error: 'Bir saniye nefes alıp tekrar dene.' });
      }

      const body = await readJsonBody(req);
      const qId = Number(body.questionId);
      const rawAnswer = String(body.answer || '').trim().slice(0, 1200);
      const q = (config.questions || []).find((item) => Number(item.id) === qId);
      if (!q) return sendJson(res, 404, { ok: false, error: 'Soru bulunamadı.' });
      if (!rawAnswer) return sendJson(res, 400, { ok: false, error: 'Küçük de olsa bir şey yaz.' });

      const store = loadStore();
      const now = new Date();
      let passed = true;
      let wrongCount = 0;

      if (q.type === 'locked') {
        passed = answersMatch(rawAnswer, q.answers || []);
        if (!passed) {
          wrongCount = store.attempts.filter(
            (a) => Number(a.questionId) === qId && a.correct === false
          ).length + 1;
        }
      }

      const entry = {
        id: crypto.randomUUID(),
        timestamp: now.toISOString(),
        timestampTr: formatIstanbulTimestamp(now),
        questionId: q.id,
        type: q.type === 'locked' ? 'locked' : 'open',
        prompt: q.prompt,
        answer: rawAnswer,
        correct: passed,
        preview: Boolean(win.preview)
      };

      store.attempts.push(entry);
      if (passed) {
        const existing = store.latestByQuestion[String(q.id)];
        if (!entry.preview || !existing || existing.preview) {
          store.latestByQuestion[String(q.id)] = {
            questionId: q.id,
            type: entry.type,
            prompt: q.prompt,
            answer: rawAnswer,
            passed: true,
            timestamp: entry.timestamp,
            timestampTr: entry.timestampTr,
            preview: entry.preview
          };
        }
      }
      saveStore(store);

      if (!passed) {
        return sendJson(res, 200, {
          ok: true,
          passed: false,
          wrongCount,
          hint: q.hint || '',
          message: 'Sanki başka bir şeydi... Tekrar dene.'
        });
      }

      return sendJson(res, 200, {
        ok: true,
        passed: true,
        questionId: q.id,
        savedAnswer: rawAnswer,
        message: q.type === 'locked' ? 'Hatırladın.' : 'Kaydedildi.'
      });
    }

    // ---- Protected media streaming with HTTP Range support ----
    if (req.method === 'GET' && pathname.startsWith('/api/media/')) {
      if (win.status === 'waiting') return sendJson(res, 403, { error: 'Henüz açılmadı.' });
      if (win.status === 'expired') return sendJson(res, 410, { error: 'Süresi doldu.' });
      if (!isUnlocked(req) && !isAdminAuthenticated(req, config)) {
        return sendJson(res, 401, { error: 'Yetkisiz.' });
      }

      const rest = pathname.slice('/api/media/'.length).split('/');
      if (rest.length !== 2) {
        res.writeHead(404);
        res.end('Bulunamadı');
        return;
      }
      const [kind, encodedName] = rest;
      if (!['photos', 'videos', 'audio'].includes(kind)) {
        res.writeHead(404);
        res.end('Bulunamadı');
        return;
      }
      const safeName = path.basename(decodeURIComponent(encodedName));
      const baseDir = path.resolve(ASSETS_DIR, kind);
      const targetPath = path.resolve(baseDir, safeName);
      if (!targetPath.startsWith(baseDir + path.sep)) {
        res.writeHead(403);
        res.end('Yasak');
        return;
      }
      return streamFileWithRange(req, res, targetPath, 'private, max-age=86400');
    }

    // ---- Admin endpoints ----
    if (req.method === 'POST' && pathname === '/api/admin/login') {
      if (isRateLimited(ip, 'admin', 20, 60_000)) {
        return sendJson(res, 429, { ok: false, error: 'Çok fazla deneme.' });
      }
      const body = await readJsonBody(req);
      if (!safeEqual(String(body.key || ''), config.adminKey)) {
        return sendJson(res, 401, { ok: false, error: 'Yönetici şifresi yanlış.' });
      }
      const token = signToken({ role: 'admin', exp: Date.now() + 1000 * 60 * 60 * 72 });
      return sendJson(
        res,
        200,
        { ok: true },
        { 'Set-Cookie': makeCookieHeader('a25_admin', token, req, 60 * 60 * 72) }
      );
    }

    if (req.method === 'POST' && pathname === '/api/admin/logout') {
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': clearCookieHeader('a25_admin', req) });
    }

    if (req.method === 'GET' && pathname === '/api/admin/answers') {
      if (!isAdminAuthenticated(req, config)) {
        return sendJson(res, 401, { error: 'Yönetici girişi gerekli.' });
      }
      const store = loadStore();
      const media = buildMediaPayload(config);
      return sendJson(res, 200, {
        window: getWindowStatus(config, false),
        previewModeConfig: Boolean(config.previewMode),
        mediaCounts: media.counts,
        totalQuestions: (config.questions || []).length,
        questions: (config.questions || []).map((q) => ({
          id: q.id,
          type: q.type,
          prompt: q.prompt,
          latest: store.latestByQuestion[String(q.id)] || null
        })),
        attempts: store.attempts.slice().reverse()
      });
    }

    if (req.method === 'GET' && pathname === '/api/admin/export.csv') {
      if (!isAdminAuthenticated(req, config)) {
        return sendJson(res, 401, { error: 'Yönetici girişi gerekli.' });
      }
      if (!fs.existsSync(ANSWERS_CSV)) {
        saveStore(loadStore());
      }
      const csv = fs.readFileSync(ANSWERS_CSV);
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="askin-cevaplar.csv"',
        'Cache-Control': 'no-store'
      });
      res.end(csv);
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/admin/answers') {
      if (!isAdminAuthenticated(req, config)) {
        return sendJson(res, 401, { error: 'Yönetici girişi gerekli.' });
      }
      saveStore({ attempts: [], latestByQuestion: {} });
      return sendJson(res, 200, { ok: true });
    }

    // ---- Static routes ----
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (pathname === '/admin' || pathname === '/admin/') {
        return streamFileWithRange(req, res, path.join(PUBLIC_DIR, 'admin.html'), 'no-store');
      }
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const safePath = path.resolve(PUBLIC_DIR, rel);
      if (safePath.startsWith(PUBLIC_DIR + path.sep) && fs.existsSync(safePath) && fs.statSync(safePath).isFile()) {
        return streamFileWithRange(req, res, safePath, rel.endsWith('.html') ? 'no-store' : 'public, max-age=300');
      }
      // Fallback to SPA index.html
      if (!pathname.startsWith('/api/')) {
        return streamFileWithRange(req, res, path.join(PUBLIC_DIR, 'index.html'), 'no-store');
      }
    }

    res.writeHead(404);
    res.end('Bulunamadı');
  } catch (err) {
    console.error('Sunucu hatası:', err);
    if (!res.headersSent) sendJson(res, 500, { error: 'Beklenmeyen bir hata oluştu.' });
    else res.end();
  }
});

const initialConfig = getConfig();
const PORT = Number(process.env.PORT || initialConfig.port || 3000);
const HOST = process.env.HOST || '0.0.0.0';

server.listen(PORT, HOST, () => {
  const lanIp = getLocalLanIp();
  const cfg = getConfig();
  const media = buildMediaPayload(cfg);
  console.log('');
  console.log('  ✿  Aşkın — 23 Aralık Doğum Günü Sayfası Hazır');
  console.log('  ────────────────────────────────────────────────────');
  console.log(`  Canlı Adres (yerel):    http://localhost:${PORT}`);
  console.log(`  Telefondan (aynı Wi-Fi): http://${lanIp}:${PORT}`);
  console.log(`  Önizleme (hemen test):  http://localhost:${PORT}/?preview=${cfg.adminKey}`);
  console.log(`  Cevap Paneli (Admin):   http://localhost:${PORT}/admin`);
  console.log(`  Admin Şifresi:          ${cfg.adminKey}`);
  console.log('  ────────────────────────────────────────────────────');
  console.log(`  Açılış: 23 Aralık 2026 00:00  |  Kapanış: 23 Aralık 2026 23:59`);
  console.log(`  Medya:  ${media.counts.photos} fotoğraf · ${media.counts.videos} video · ${media.counts.audio} şarkı`);
  console.log('');
});

