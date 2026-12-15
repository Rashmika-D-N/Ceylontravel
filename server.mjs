import { createServer } from 'node:http';
import { mkdirSync, createReadStream, statSync } from 'node:fs';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { DatabaseSync } from 'node:sqlite';
import { categories, locations, modes, samples } from './catalog.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));
const publicDir = resolve(root, 'public');
const production = process.env.NODE_ENV === 'production';
const demo = process.env.CEYLON_DEMO ? process.env.CEYLON_DEMO === '1' : !production;
const origin = process.env.APP_ORIGIN && new URL(process.env.APP_ORIGIN).origin;
const dataDir = resolve(root, process.env.DATA_DIR || 'data');
const hashPassword = promisify(scrypt);
const dayMs = 86_400_000;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const cookieName = production ? '__Host-ceylon' : 'ceylon_session';
const sessionAge = 14 * dayMs;
const roles = ['traveller', 'driver', 'owner'];
const loginAttempts = new Map();
const newId = () => randomUUID();
const now = () => new Date().toISOString();
const localDay = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Colombo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const tokenHash = token => createHash('sha256').update(token).digest('hex');

if (production && !origin?.startsWith('https://')) throw new Error('Set APP_ORIGIN to the public HTTPS origin in production.');
mkdirSync(dataDir, { recursive: true });
const db = new DatabaseSync(resolve(dataDir, 'marketplace.sqlite'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;
  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL, role TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS listings (
    id TEXT PRIMARY KEY, owner_id TEXT REFERENCES accounts(id), title TEXT NOT NULL,
    category TEXT NOT NULL, mode TEXT NOT NULL, location TEXT NOT NULL, seats INTEGER NOT NULL,
    rate INTEGER NOT NULL, transmission TEXT NOT NULL, image TEXT NOT NULL, description TEXT NOT NULL,
    audience TEXT NOT NULL DEFAULT 'all', ac INTEGER NOT NULL DEFAULT 1, deposit INTEGER NOT NULL DEFAULT 0,
    state TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, sample INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY, listing_id TEXT NOT NULL REFERENCES listings(id), kind TEXT NOT NULL,
    mime TEXT NOT NULL, data BLOB NOT NULL, UNIQUE(listing_id, kind)
  );
  CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY, requester_id TEXT NOT NULL REFERENCES accounts(id),
    listing_id TEXT NOT NULL REFERENCES listings(id), provider_id TEXT REFERENCES accounts(id),
    title TEXT NOT NULL, start_date TEXT NOT NULL, end_date TEXT NOT NULL, mode TEXT NOT NULL,
    passengers INTEGER NOT NULL, amount INTEGER NOT NULL, deposit INTEGER NOT NULL, status TEXT NOT NULL,
    itinerary TEXT NOT NULL DEFAULT '', created TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS bookings_calendar ON bookings(listing_id, status, start_date, end_date);
  CREATE TABLE IF NOT EXISTS blocked_dates (
    id TEXT PRIMARY KEY, listing_id TEXT NOT NULL REFERENCES listings(id),
    start_date TEXT NOT NULL, end_date TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS listing_blackouts ON blocked_dates(listing_id,start_date,end_date);
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY, booking_id TEXT NOT NULL REFERENCES bookings(id),
    author_id TEXT NOT NULL REFERENCES accounts(id), body TEXT NOT NULL, created TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS reviews (
    booking_id TEXT PRIMARY KEY REFERENCES bookings(id), rating INTEGER NOT NULL, body TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS itineraries (
    user_id TEXT PRIMARY KEY REFERENCES accounts(id), plan TEXT NOT NULL
  );
`);

const sql = query => db.prepare(query);
const insertListing = sql(`INSERT OR IGNORE INTO listings
 (id,owner_id,title,category,mode,location,seats,rate,transmission,image,description,audience,ac,deposit,state,sample)
 VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
if (demo) {
  for (const item of samples) {
    insertListing.run(item.id, null, item.title, item.category, item.mode, item.location, item.seats,
      item.rate, item.transmission, item.image, item.description, 'all', 1, 0, 'approved', 1);
  }
}

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new HttpError(status, message); };
const clean = (value, max, min = 0) => {
  const str = typeof value === 'string' ? value.trim() : '';
  if (str.length < min || str.length > max) fail(400, 'Check the required fields and their lengths.');
  return str;
};
const integer = (value, min, max) => {
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) fail(400, 'One of the numbers is outside the allowed range.');
  return number;
};
const oneOf = (value, options) => {
  if (!options.includes(value)) fail(400, 'Choose one of the available options.');
  return value;
};
const emailOf = value => {
  const email = clean(value, 254, 5).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Enter a valid email address.');
  return email;
};
const validDate = value => datePattern.test(value || '') && Number.isFinite(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

async function passwordDigest(password, salt = randomBytes(16).toString('hex')) {
  return salt + ':' + (await hashPassword(password, salt, 64)).toString('hex');
}
if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
  const email = emailOf(process.env.ADMIN_EMAIL);
  const password = process.env.ADMIN_PASSWORD;
  if (password.length < 14 || password.length > 128) throw new Error('ADMIN_PASSWORD must contain 14–128 characters.');
  const prior = sql('SELECT role FROM accounts WHERE email = ?').get(email);
  if (prior && prior.role !== 'admin') throw new Error('ADMIN_EMAIL already belongs to a marketplace account.');
  if (!prior) sql('INSERT INTO accounts VALUES (?,?,?,?,?)').run(newId(), 'Marketplace administrator', email, await passwordDigest(password), 'admin');
}

function transaction(work) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const value = work();
    db.exec('COMMIT');
    return value;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

function json(res, body, status = 200) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readJson(req) {
  if (!/^application\/json(?:;|$)/i.test(req.headers['content-type'] || '')) fail(415, 'Send a JSON request.');
  const chunks = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > 17_000_000) fail(413, 'The submission is too large.');
    chunks.push(chunk);
  }
  try {
    const body = JSON.parse(Buffer.concat(chunks).toString());
    if (!body || Array.isArray(body) || typeof body !== 'object') throw new Error();
    return body;
  } catch { fail(400, 'The submission could not be read.'); }
}

function sessionToken(req) {
  return (req.headers.cookie || '').split(';').map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
}
function currentUser(req) {
  const token = sessionToken(req);
  if (!token || !/^[a-f\d]{64}$/.test(token)) return null;
  return sql(`SELECT a.id,a.name,a.email,a.role FROM accounts a JOIN sessions s ON s.user_id = a.id
    WHERE s.token = ? AND s.expires > ?`).get(tokenHash(token), Date.now()) || null;
}
function requireUser(user, allowed) {
  if (!user) fail(401, 'Sign in to continue.');
  if (allowed && !allowed.includes(user.role)) fail(403, 'This action is unavailable for your account.');
  return user;
}
function sessionCookie(res, token, seconds) {
  res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${seconds}${production ? '; Secure' : ''}`);
}
function createSession(req, res, user) {
  const oldToken = sessionToken(req);
  if (oldToken) sql('DELETE FROM sessions WHERE token = ?').run(tokenHash(oldToken));
  sql('DELETE FROM sessions WHERE expires < ?').run(Date.now());
  const token = randomBytes(32).toString('hex');
  sql('INSERT INTO sessions VALUES (?,?,?)').run(tokenHash(token), user.id, Date.now() + sessionAge);
  sessionCookie(res, token, sessionAge / 1000);
}
function throttle(req, email) {
  const time = Date.now();
  for (const [key, entry] of loginAttempts) if (entry.expires < time) loginAttempts.delete(key);
  const key = req.socket.remoteAddress + ':' + email;
  const ip = req.socket.remoteAddress;
  if ((loginAttempts.get(key)?.count || 0) >= 10 || (loginAttempts.get(ip)?.count || 0) >= 150) fail(429, 'Too many attempts. Try again in 15 minutes.');
  for (const item of [key, ip]) {
    const entry = loginAttempts.get(item) || { count: 0, expires: time + 900_000 };
    entry.count++;
    loginAttempts.set(item, entry);
  }
}

const listingColumns = `l.id,l.title,l.category,l.mode,l.location,l.seats,l.rate,l.transmission,l.image,
  l.description,l.audience,l.ac,l.deposit,l.state,l.active,l.sample,
  CASE WHEN EXISTS (SELECT 1 FROM accounts a WHERE a.id=l.owner_id AND a.role='driver') THEN l.owner_id END AS driver_id,
  (SELECT ROUND(AVG(r.rating),1) FROM reviews r JOIN bookings b ON b.id=r.booking_id WHERE b.listing_id=l.id) AS rating`;
const getListing = id => sql('SELECT * FROM listings WHERE id = ?').get(id);
function verifiedDriver(user) {
  return user?.role === 'driver' && Boolean(sql("SELECT 1 FROM listings WHERE owner_id=? AND mode='driver' AND state='approved'").get(user.id));
}
function visible(listing, canRent) {
  return listing && listing.active && listing.state === 'approved' && (!listing.sample || demo) &&
    (listing.audience !== 'drivers' || canRent);
}
function exposedListing(item, canRent) {
  const { driver_id: _, ...listing } = item;
  if (listing.audience === 'mixed' && !canRent) {
    listing.mode = 'chauffeur';
    listing.audience = 'all';
  }
  return listing;
}
function dateRange(start, end) {
  const duration = Math.round((Date.parse(end) - Date.parse(start)) / dayMs) + 1;
  if (!validDate(start) || !validDate(end) || start < localDay() || duration < 1 || duration > 90) {
    fail(400, 'Choose dates on or after today for a period of up to 90 days.');
  }
  return duration;
}
function expireRequests() {
  sql("UPDATE bookings SET status = 'expired' WHERE status = 'requested' AND (created < ? OR end_date < ?)")
    .run(new Date(Date.now() - 2 * dayMs).toISOString(), localDay());
}
function getListings(url, user) {
  expireRequests();
  const params = url.searchParams;
  const location = params.get('location');
  const category = params.get('category');
  const mode = params.get('mode');
  const seats = Number(params.get('passengers') || 0);
  const start = params.get('start');
  const end = params.get('end');
  const rentals = params.has('rentals');
  const canRent = verifiedDriver(user);
  if (rentals && !canRent) return [];
  let listings = sql(`SELECT ${listingColumns} FROM listings l ORDER BY rowid`).all()
    .filter(row => visible(row, canRent) && (!location || row.location === location) &&
      (!category || row.category === category) && (!rentals || ['drivers', 'mixed'].includes(row.audience)))
    .map(row => ({ ...exposedListing(row, canRent), driverId: row.driver_id }))
    .filter(row =>
      (mode ? row.mode === mode || (row.mode === 'both' && ['self', 'chauffeur'].includes(mode)) : row.mode !== 'driver') &&
      (!seats || row.mode === 'driver' || row.seats >= seats) && (!params.has('ac') || row.ac));
  if (validDate(start) && validDate(end) && end >= start) {
    const reserved = sql(`SELECT listing_id,provider_id FROM bookings WHERE status IN ('requested','confirmed')
      AND start_date <= ? AND end_date >= ?`).all(end, start);
    const busyListings = new Set(reserved.map(row => row.listing_id));
    const busyDrivers = new Set(reserved.map(row => row.provider_id).filter(Boolean));
    const blocked = new Set(sql('SELECT listing_id FROM blocked_dates WHERE start_date<=? AND end_date>=?').all(end, start).map(row => row.listing_id));
    listings = listings.filter(row => !busyListings.has(row.id) && !busyDrivers.has(row.driverId) && !blocked.has(row.id));
  }
  if (params.get('sort') === 'low') listings.sort((a, b) => a.rate - b.rate);
  if (params.get('sort') === 'high') listings.sort((a, b) => b.rate - a.rate);
  return listings.map(({ driverId, ...listing }) => listing);
}

function readDocuments(value, kinds) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > kinds.length) fail(400, 'Check the selected documents.');
  const documents = new Map();
  for (const doc of value) {
    const kind = oneOf(doc?.kind, kinds);
    const encoded = clean(doc.base64, 5_600_000, 1);
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) fail(400, 'A document could not be read.');
    const data = Buffer.from(encoded, 'base64');
    const mime = data.subarray(0, 5).toString() === '%PDF-' ? 'application/pdf' :
      data.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'image/png' :
      data.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) ? 'image/jpeg' : null;
    if (!mime || data.length > 4_194_304) fail(400, 'Documents must be PDF, JPEG or PNG files up to 4 MB each.');
    documents.set(kind, { kind, data, mime });
  }
  return [...documents.values()];
}
function saveListing(id, body, user) {
  requireUser(user, ['owner', 'driver']);
  const previous = id ? getListing(id) : null;
  if (id && previous?.owner_id !== user.id) fail(404, 'Listing unavailable.');
  if (id && typeof body.active === 'boolean' && Object.keys(body).length === 1) {
    sql('UPDATE listings SET active = ? WHERE id = ?').run(Number(body.active), id);
    return { id };
  }
  const mode = oneOf(body.mode, user.role === 'owner' ? ['self', 'chauffeur', 'both'] : ['driver', 'chauffeur']);
  if (previous && (previous.mode === 'driver') !== (mode === 'driver')) fail(400, 'Create a new listing for a different service.');
  const driver = mode === 'driver';
  const audience = driver || user.role === 'driver' ? 'all' : oneOf(body.audience, ['all', 'drivers', 'mixed']);
  if (audience === 'drivers' && mode !== 'self') fail(400, 'Driver rentals use the self-drive booking option.');
  if (audience === 'mixed' && mode !== 'both') fail(400, 'This listing needs both booking options.');
  const category = driver ? 'Driver' : oneOf(body.category, categories);
  const title = clean(body.title, 70, 3);
  const location = oneOf(body.location, locations);
  const rate = integer(body.rate, 100, 2_000_000);
  const seats = driver ? 0 : integer(body.seats, 1, 16);
  const transmission = driver ? '' : oneOf(body.transmission, ['Automatic', 'Manual']);
  const image = driver ? '/assets/driver.webp' : ({ Sedan: '/assets/sedan.webp', SUV: '/assets/suv.webp', Van: '/assets/van.webp', Minibus: '/assets/van.webp', '4×4': '/assets/4x4.webp' })[category];
  const description = clean(body.description, 1200, 12);
  const deposit = driver ? 0 : integer(body.deposit || 0, 0, 2_000_000);
  const ac = driver ? 0 : Number(Boolean(body.ac));
  const kinds = driver ? ['licence'] : ['registration', 'insurance'];
  const documents = readDocuments(body.documents, [...kinds, 'photo']);
  const target = id || newId();
  return transaction(() => {
    if (driver && !id && sql("SELECT 1 FROM listings WHERE owner_id=? AND mode='driver'").get(user.id)) {
      fail(409, 'You already have a driver profile. Edit it from your dashboard.');
    }
    const saved = sql('SELECT kind FROM documents WHERE listing_id = ?').all(target).map(doc => doc.kind);
    if ((!demo || saved.length || documents.length) && kinds.some(kind => !saved.includes(kind) && !documents.some(doc => doc.kind === kind))) {
      fail(400, 'Attach the required verification documents.');
    }
    if (previous) {
      sql(`UPDATE listings SET title=?,category=?,mode=?,location=?,seats=?,rate=?,transmission=?,image=?,
        description=?,audience=?,ac=?,deposit=?,state='pending' WHERE id=?`)
        .run(title, category, mode, location, seats, rate, transmission, image, description, audience, ac, deposit, target);
    } else {
      insertListing.run(target, user.id, title, category, mode, location, seats, rate, transmission, image,
        description, audience, ac, deposit, 'pending', 0);
    }
    for (const doc of documents) {
      if (doc.kind === 'photo' && doc.mime === 'application/pdf') fail(400, 'Use a JPEG or PNG for the listing photo.');
      sql(`INSERT INTO documents VALUES (?,?,?,?,?) ON CONFLICT(listing_id,kind)
        DO UPDATE SET mime=excluded.mime,data=excluded.data`).run(newId(), target, doc.kind, doc.mime, doc.data);
    }
    const photo = sql("SELECT id FROM documents WHERE listing_id=? AND kind='photo'").get(target);
    if (photo) sql('UPDATE listings SET image=? WHERE id=?').run('/api/media/' + photo.id, target);
    return { id: target };
  });
}

function createBooking(body, user) {
  requireUser(user, roles);
  const { start, end } = body;
  const duration = dateRange(start, end);
  return transaction(() => {
    expireRequests();
    const listing = getListing(clean(body.listing, 80, 1));
    const canRent = verifiedDriver(user);
    if (!visible(listing, canRent) || listing.owner_id === user.id) fail(404, 'This listing is unavailable for booking.');
    const offered = exposedListing(listing, canRent).mode;
    const mode = oneOf(body.mode, offered === 'both' ? ['self', 'chauffeur'] : [offered]);
    const passengers = integer(body.passengers, 1, mode === 'driver' ? 16 : listing.seats);
    const provider = listing.owner_id && sql("SELECT id FROM accounts WHERE id=? AND role='driver'").get(listing.owner_id);
    const reserved = sql(`SELECT 1 FROM bookings WHERE (listing_id=? OR provider_id=?) AND status IN ('requested','confirmed')
        AND start_date <= ? AND end_date >= ?`).get(listing.id, provider?.id || null, end, start);
    const blocked = sql('SELECT 1 FROM blocked_dates WHERE listing_id=? AND start_date<=? AND end_date>=?').get(listing.id, end, start);
    if (reserved || blocked) fail(409, 'Those dates are unavailable. Try another date range.');
    if (sql("SELECT COUNT(*) AS total FROM bookings WHERE requester_id=? AND status='requested'").get(user.id).total >= 8) {
      fail(409, 'You already have eight booking requests awaiting a reply.');
    }
    const id = newId();
    const status = listing.sample ? 'confirmed' : 'requested';
    const amount = listing.rate * duration;
    sql('INSERT INTO bookings VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id, user.id, listing.id, listing.owner_id,
      listing.title, start, end, mode, passengers, amount, listing.deposit, status, clean(body.itinerary, 3600), now());
    return { id, status, amount, sample: Boolean(listing.sample) };
  });
}

const bookingSelect = `SELECT b.*,l.sample,r.rating,r.body AS review,
  a.name AS requester,p.name AS provider FROM bookings b JOIN listings l ON l.id=b.listing_id
  JOIN accounts a ON a.id=b.requester_id LEFT JOIN accounts p ON p.id=b.provider_id
  LEFT JOIN reviews r ON r.booking_id=b.id`;
function userBooking(id, user) {
  requireUser(user);
  expireRequests();
  const booking = sql(bookingSelect + ' WHERE b.id=?').get(id);
  if (!booking || ![booking.requester_id, booking.provider_id].includes(user.id)) fail(404, 'Booking unavailable.');
  return booking;
}
function updateBooking(id, body, user) {
  return transaction(() => {
    const b = userBooking(id, user);
    const provider = b.provider_id === user.id;
    const choices = new Set();
    if (b.status === 'requested' && provider && b.start_date >= localDay()) choices.add('confirmed').add('declined');
    if (['requested', 'confirmed'].includes(b.status) && b.start_date >= localDay()) choices.add('cancelled');
    if (b.status === 'confirmed' && provider && b.end_date <= localDay()) choices.add('completed');
    const status = oneOf(body.status, [...choices]);
    sql('UPDATE bookings SET status=? WHERE id=?').run(status, id);
    return { status };
  });
}

function shareablePlan(value) {
  if (!value || !Array.isArray(value.days) || value.days.length < 1 || value.days.length > 30) fail(400, 'Add between 1 and 30 itinerary days.');
  return {
    days: value.days.map(day => ({ from: oneOf(day.from || '', ['', ...locations]), to: oneOf(day.to || '', ['', ...locations]), note: clean(day.note, 140) })),
    passengers: integer(value.passengers, 1, 16),
    category: oneOf(value.category || '', ['', ...categories])
  };
}

async function api(req, res, url) {
  const { pathname } = url;
  const method = req.method;
  const user = currentUser(req);
  if (method !== 'GET') {
    const allowedOrigin = origin || 'http://' + req.headers.host;
    if (req.headers.origin && req.headers.origin !== allowedOrigin) fail(403, 'This request origin is unavailable.');
    if (req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'This request origin is unavailable.');
  }
  if (method === 'GET' && pathname === '/api/bootstrap') return json(res, { user, demo, locations, categories, modes, today: localDay() });
  if (method === 'POST' && ['/api/register', '/api/login'].includes(pathname)) {
    const body = await readJson(req);
    const email = emailOf(body.email);
    const password = typeof body.password === 'string' ? body.password : '';
    if (!password || password.length > 128) fail(400, 'Enter a password between 1 and 128 characters.');
    throttle(req, email);
    const existing = sql('SELECT * FROM accounts WHERE email=?').get(email);
    let account;
    if (pathname === '/api/register') {
      if (password.length < 10) fail(400, 'Choose a password with at least 10 characters.');
      if (existing) fail(409, 'An account already uses that email.');
      account = { id: newId(), name: clean(body.name, 80, 2), email, role: oneOf(body.role, roles) };
      const passwordHash = await passwordDigest(password);
      if (sql('SELECT 1 FROM accounts WHERE email=?').get(email)) fail(409, 'An account already uses that email.');
      sql('INSERT INTO accounts VALUES (?,?,?,?,?)').run(account.id, account.name, email, passwordHash, account.role);
    } else {
      const computed = await passwordDigest(password, existing?.password.split(':')[0] || 'ceylon-login-padding');
      if (!existing || !timingSafeEqual(Buffer.from(computed), Buffer.from(existing.password))) fail(401, 'Email or password is incorrect.');
      const { password: _, ...publicAccount } = existing;
      account = publicAccount;
    }
    createSession(req, res, account);
    return json(res, { user: account }, pathname === '/api/register' ? 201 : 200);
  }
  if (method === 'POST' && pathname === '/api/logout') {
    const token = sessionToken(req);
    if (token) sql('DELETE FROM sessions WHERE token=?').run(tokenHash(token));
    sessionCookie(res, '', 0);
    return json(res, {});
  }
  if (method === 'GET' && pathname === '/api/listings') return json(res, getListings(url, user));
  if (method === 'POST' && pathname === '/api/listings') return json(res, saveListing(null, await readJson(req), user), 201);
  const listingRoute = pathname.match(/^\/api\/listings\/([\w-]+)$/);
  if (listingRoute && method === 'PATCH') return json(res, saveListing(listingRoute[1], await readJson(req), user));
  if (listingRoute && method === 'GET') {
    const item = sql(`SELECT ${listingColumns} FROM listings l WHERE l.id=?`).get(listingRoute[1]);
    const canRent = verifiedDriver(user);
    if (!visible(item, canRent)) fail(404, 'Listing unavailable.');
    const reviews = sql(`SELECT r.rating,r.body,a.name FROM reviews r JOIN bookings b ON b.id=r.booking_id
      JOIN accounts a ON a.id=b.requester_id WHERE b.listing_id=? ORDER BY b.created DESC LIMIT 12`)
      .all(item.id).map(({ name, ...review }) => ({ ...review, name: name.split(' ')[0] }));
    return json(res, { ...exposedListing(item, canRent), reviews });
  }
  const calendarRoute = pathname.match(/^\/api\/listings\/([\w-]+)\/availability(?:\/([\w-]+))?$/);
  if (calendarRoute) {
    requireUser(user, ['owner', 'driver']);
    const [, listing, block] = calendarRoute;
    if (getListing(listing)?.owner_id !== user.id) fail(404, 'Listing unavailable.');
    if (method === 'GET' && !block) return json(res, sql('SELECT * FROM blocked_dates WHERE listing_id=? AND end_date>=? ORDER BY start_date').all(listing, localDay()));
    if (method === 'DELETE' && block) {
      const result = sql('DELETE FROM blocked_dates WHERE id=? AND listing_id=?').run(block, listing);
      if (!result.changes) fail(404, 'Date block unavailable.');
      return json(res, {});
    }
    if (method === 'POST' && !block) {
      const { start, end } = await readJson(req);
      dateRange(start, end);
      const id = newId();
      transaction(() => {
        expireRequests();
        if (sql(`SELECT 1 FROM bookings WHERE listing_id=? AND status IN ('requested','confirmed')
          AND start_date<=? AND end_date>=?`).get(listing, end, start)) fail(409, 'Some of those dates already have a booking request or reservation.');
        if (sql('SELECT 1 FROM blocked_dates WHERE listing_id=? AND start_date<=? AND end_date>=?').get(listing, end, start)) {
          fail(409, 'That range overlaps a date block already on the calendar.');
        }
        sql('INSERT INTO blocked_dates VALUES (?,?,?,?)').run(id, listing, start, end);
      });
      return json(res, { id }, 201);
    }
  }
  const media = pathname.match(/^\/api\/media\/([\w-]+)$/);
  if (media && method === 'GET') {
    const doc = sql('SELECT * FROM documents WHERE id=?').get(media[1]);
    if (!doc) fail(404, 'File unavailable.');
    const listing = getListing(doc.listing_id);
    const publicPhoto = doc.kind === 'photo' && visible(listing, verifiedDriver(user));
    if (!publicPhoto && (!user || (user.role !== 'admin' && user.id !== listing.owner_id))) fail(404, 'File unavailable.');
    const extension = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg' }[doc.mime];
    res.writeHead(200, {
      'Content-Type': doc.mime, 'Cache-Control': 'private, no-store',
      'Content-Disposition': (doc.kind === 'photo' ? 'inline' : 'attachment') + '; filename="' + doc.kind + '.' + extension + '"'
    });
    return res.end(doc.data);
  }
  if (method === 'POST' && pathname === '/api/bookings') return json(res, createBooking(await readJson(req), user), 201);
  const bookingRoute = pathname.match(/^\/api\/bookings\/([\w-]+)(?:\/(messages|review))?$/);
  if (bookingRoute) {
    const [, id, section] = bookingRoute;
    if (method === 'PATCH' && !section) return json(res, updateBooking(id, await readJson(req), user));
    const booking = userBooking(id, user);
    if (section === 'messages' && method === 'GET') return json(res, sql(`SELECT m.id,m.author_id,m.body,m.created,a.name FROM messages m
      JOIN accounts a ON a.id=m.author_id WHERE m.booking_id=? ORDER BY m.created LIMIT 300`).all(id));
    if (section === 'messages' && method === 'POST') {
      if (!booking.provider_id) fail(400, 'Sample bookings have no provider to message.');
      const body = await readJson(req);
      if (sql('SELECT COUNT(*) AS total FROM messages WHERE booking_id=?').get(id).total >= 300) fail(409, 'This conversation is full.');
      sql('INSERT INTO messages VALUES (?,?,?,?,?)').run(newId(), id, user.id, clean(body.message, 1500, 1), now());
      return json(res, {}, 201);
    }
    if (section === 'review' && method === 'POST') {
      if (booking.requester_id !== user.id || booking.status !== 'completed') fail(403, 'Reviews are available after a completed trip.');
      const body = await readJson(req);
      sql('INSERT INTO reviews VALUES (?,?,?) ON CONFLICT(booking_id) DO UPDATE SET rating=excluded.rating,body=excluded.body')
        .run(id, integer(body.rating, 1, 5), clean(body.review, 1000, 3));
      return json(res, {});
    }
  }
  if (pathname === '/api/workspace' && method === 'GET') {
    requireUser(user);
    expireRequests();
    const publicFields = `SELECT ${listingColumns} FROM listings l`;
    const listings = sql(publicFields + ' WHERE l.owner_id=?').all(user.id);
    const bookings = sql(bookingSelect + ' WHERE b.requester_id=? OR b.provider_id=? ORDER BY b.created DESC').all(user.id, user.id);
    return json(res, { listings, bookings });
  }
  if (pathname === '/api/admin/queue' && method === 'GET') {
    requireUser(user, ['admin']);
    return json(res, sql(`SELECT ${listingColumns},a.name FROM listings l JOIN accounts a ON a.id=l.owner_id
      WHERE l.state='pending' ORDER BY l.rowid`).all().map(item => ({
      ...item, documents: sql('SELECT id,kind FROM documents WHERE listing_id=?').all(item.id)
    })));
  }
  const adminRoute = pathname.match(/^\/api\/admin\/listings\/([\w-]+)$/);
  if (adminRoute && method === 'PATCH') {
    requireUser(user, ['admin']);
    const body = await readJson(req);
    const state = oneOf(body.state, ['approved', 'rejected']);
    if (!sql("UPDATE listings SET state=? WHERE id=? AND state='pending'").run(state, adminRoute[1]).changes) fail(404, 'This submission is outside the review queue.');
    return json(res, { state });
  }
  if (pathname === '/api/itinerary') {
    requireUser(user);
    if (method === 'GET') {
      const row = sql('SELECT plan FROM itineraries WHERE user_id=?').get(user.id);
      return json(res, { plan: row ? JSON.parse(row.plan) : null });
    }
    if (method === 'PUT') {
      const plan = shareablePlan(await readJson(req));
      sql('INSERT INTO itineraries VALUES (?,?) ON CONFLICT(user_id) DO UPDATE SET plan=excluded.plan').run(user.id, JSON.stringify(plan));
      return json(res, { plan });
    }
  }
  fail(404, 'This page could not be found.');
}

const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.ico': 'image/x-icon'
};
function staticFile(req, res, pathname) {
  if (!['GET', 'HEAD'].includes(req.method)) fail(405, 'Method unavailable.');
  const path = resolve(publicDir, '.' + (pathname === '/' ? '/index.html' : decodeURIComponent(pathname)));
  if (!path.startsWith(publicDir + sep) || !types[extname(path)]) fail(404, 'This page could not be found.');
  const stat = statSync(path, { throwIfNoEntry: false });
  if (!stat?.isFile()) fail(404, 'This page could not be found.');
  res.writeHead(200, {
    'Content-Type': types[extname(path)], 'Content-Length': stat.size,
    'Cache-Control': pathname.startsWith('/assets/') ? 'public, max-age=86400' : 'no-cache'
  });
  if (req.method === 'HEAD') return res.end();
  createReadStream(path).on('error', () => res.destroy()).pipe(res);
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  if (production) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else staticFile(req, res, url.pathname);
  } catch (error) {
    if (res.headersSent) return res.destroy();
    if (!(error instanceof HttpError)) {
      console.error(error);
      return json(res, { error: 'Something went wrong. Try again shortly.' }, 500);
    }
    json(res, { error: error.message }, error.status);
  }
});
server.requestTimeout = 30_000;
server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => {
  const address = server.address();
  console.log(`CeylonDrive listening on http://${address.address}:${address.port}`);
});
