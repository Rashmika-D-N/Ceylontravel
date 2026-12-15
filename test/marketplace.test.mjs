import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, rmdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const root = fileURLToPath(new URL('../', import.meta.url));
const password = 'Synthetic-password-32';
const documentData = Buffer.from('%PDF-1.7\n%%EOF\n').toString('base64');
const dayAfter = (date, days) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

test('verified rentals, availability, and booking access work across marketplace roles', { timeout: 25_000 }, async context => {
  const dataDir = await mkdtemp(resolve(root, '.test-db-'));
  const child = spawn(process.execPath, ['server.mjs'], {
    cwd: root,
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: '0', DATA_DIR: dataDir,
      NODE_ENV: 'test', CEYLON_DEMO: '1', APP_ORIGIN: '',
      ADMIN_EMAIL: 'review@example.test', ADMIN_PASSWORD: password
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  context.after(async () => {
    if (child.exitCode === null && child.signalCode === null && child.pid) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    const files = await readdir(dataDir);
    await Promise.all(files.map(name => rm(resolve(dataDir, name), { force: true })));
    await rmdir(dataDir);
  });
  let serverError = '';
  child.stderr.setEncoding('utf8').on('data', chunk => { serverError += chunk; });
  const base = await new Promise((resolveBase, reject) => {
    let output = '';
    child.stdout.setEncoding('utf8').on('data', chunk => {
      output += chunk;
      const match = output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) resolveBase(match[0]);
    });
    child.once('error', reject);
    child.once('exit', code => reject(new Error('Server exited with code ' + code + '\n' + serverError)));
  });
  async function request(path, { method = 'GET', cookie = '', body, status = 200 } = {}) {
    const headers = {};
    if (cookie) headers.Cookie = cookie;
    if (body) headers['Content-Type'] = 'application/json';
    const result = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
    const payload = result.headers.get('content-type')?.includes('application/json') ? await result.json() : await result.arrayBuffer();
    if (status !== null) assert.equal(result.status, status, path + ': ' + (payload.error || ''));
    return { payload, status: result.status, cookie: result.headers.get('set-cookie')?.split(';')[0] };
  }
  const register = async role => (await request('/api/register', {
    method: 'POST', status: 201, body: { role, password, name: role + ' Test', email: role + '@example.test' }
  })).cookie;
  const { payload: bootstrap } = await request('/api/bootstrap');
  const start = dayAfter(bootstrap.today, 4);
  const end = dayAfter(start, 2);
  const [owner, driver, traveller, admin] = await Promise.all([
    register('owner'), register('driver'), register('traveller'),
    request('/api/login', { method: 'POST', body: { email: 'review@example.test', password } }).then(result => result.cookie)
  ]);
  assert.ok((await request('/api/listings')).payload.length > 0);
  const vehicle = {
    title: 'Opt-in driver rental', mode: 'self', audience: 'drivers', location: 'Ella',
    category: 'SUV', seats: 5, transmission: 'Manual', rate: 9100, deposit: 3000,
    ac: true, description: 'A reliable vehicle available for approved drivers.',
    documents: ['registration', 'insurance'].map(kind => ({ kind, base64: documentData }))
  };
  const { payload: rental } = await request('/api/listings', { method: 'POST', cookie: owner, body: vehicle, status: 201 });
  const { payload: profile } = await request('/api/listings', {
    method: 'POST', cookie: driver, status: 201,
    body: { title: 'Test Driver', mode: 'driver', location: 'Ella', rate: 8000, description: 'Experienced driver based in Ella.' }
  });
  await request('/api/listings/' + rental.id, { cookie: driver, status: 404 });
  await request('/api/admin/queue', { cookie: owner, status: 403 });
  const { payload: queue } = await request('/api/admin/queue', { cookie: admin });
  const doc = queue.find(item => item.id === rental.id).documents[0];
  await request('/api/media/' + doc.id, { cookie: driver, status: 404 });
  await request('/api/media/' + doc.id, { cookie: admin });
  await request('/api/media/' + doc.id, { cookie: owner });
  const approve = id => request('/api/admin/listings/' + id, { method: 'PATCH', cookie: admin, body: { state: 'approved' } });
  await approve(rental.id);
  await request('/api/listings/' + rental.id, { cookie: driver, status: 404 });
  await approve(profile.id);
  await request('/api/listings/' + rental.id, { cookie: traveller, status: 404 });
  await request('/api/listings/' + rental.id, { cookie: driver });
  await request('/api/listings/' + rental.id + '/availability', { cookie: traveller, status: 403 });
  const blockPath = '/api/listings/' + rental.id + '/availability';
  const { payload: block } = await request(blockPath, { method: 'POST', cookie: owner, body: { start, end }, status: 201 });
  const body = { listing: rental.id, mode: 'self', start, end, passengers: 3 };
  const query = '/api/listings?rentals&mode=self&start=' + start + '&end=' + end;
  assert.equal((await request(query, { cookie: driver })).payload.length, 0);
  await request('/api/bookings', { method: 'POST', cookie: driver, body, status: 409 });
  await request(blockPath + '/' + block.id, { method: 'DELETE', cookie: owner });
  assert.equal((await request(query, { cookie: driver })).payload[0].id, rental.id);
  const attempts = await Promise.all([1, 2].map(() => request('/api/bookings', { method: 'POST', cookie: driver, body, status: null })));
  assert.deepEqual(attempts.map(result => result.status).sort(), [201, 409]);
  const booking = attempts.find(result => result.status === 201).payload;
  assert.equal(booking.status, 'requested');
  assert.equal(booking.amount, 27_300);
  const bookingPath = '/api/bookings/' + booking.id;
  await request(bookingPath, { method: 'PATCH', cookie: driver, body: { status: 'confirmed' }, status: 400 });
  await request(bookingPath, { method: 'PATCH', cookie: owner, body: { status: 'confirmed' } });
  await request(bookingPath + '/messages', { cookie: traveller, status: 404 });
  await request(bookingPath + '/messages', { method: 'POST', cookie: owner, body: { message: 'The vehicle is ready' }, status: 201 });
  assert.equal((await request(bookingPath + '/messages', { cookie: driver })).payload[0].body, 'The vehicle is ready');
  await request(bookingPath, { method: 'PATCH', cookie: driver, body: { status: 'cancelled' } });
  assert.equal((await request(query, { cookie: driver })).payload.length, 1);
  const trip = { days: [{ from: 'Ella', to: 'Yala', note: 'Afternoon departure' }], passengers: 3, category: 'SUV' };
  await request('/api/itinerary', { method: 'PUT', cookie: traveller, body: trip });
  assert.deepEqual((await request('/api/itinerary', { cookie: traveller })).payload.plan, trip);
  assert.equal((await request('/api/itinerary', { cookie: driver })).payload.plan, null);
});
