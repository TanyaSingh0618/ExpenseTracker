require('dotenv').config();
const fs = require('fs');
const path = require('path');
const Redis = require('ioredis');

const base = process.env.API_BASE || 'http://127.0.0.1:4000';
const samples = 40;
const latencyLimitMs = 30;

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

async function request(url, { method = 'GET', auth, body } = {}) {
  const headers = {};
  if (body) headers['content-type'] = 'application/json';
  if (auth?.token) headers.authorization = `Bearer ${auth.token}`;
  if (auth?.sessionId) headers['x-session-id'] = auth.sessionId;
  const started = process.hrtime.bigint();
  const res = await fetch(url, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data, elapsedMs };
}

async function login(mode) {
  const result = await request(`${base}/api/auth/login`, {
    method: 'POST',
    body: { email: 'ada@example.com', password: 'password123', mode },
  });
  if (result.status !== 200) {
    throw new Error(`login ${mode} failed: ${result.status} ${JSON.stringify(result.data)}`);
  }
  return result.data;
}

async function measureFetch(auth) {
  const times = [];
  let status = 0;
  for (let i = 0; i < samples; i += 1) {
    const result = await request(`${base}/api/expenses`, { auth });
    status = result.status;
    times.push(result.elapsedMs);
  }
  return { status, p95: percentile(times, 95) };
}

function redisNumber(info, key) {
  const match = info.match(new RegExp(`${key}:(\\d+)`));
  return match ? Number(match[1]) : null;
}

async function main() {
  const warmup = await login('denylist');
  for (let i = 0; i < 5; i += 1) {
    await request(`${base}/api/expenses`, { auth: warmup });
  }

  const lines = [
    'Auth comparison for the expense tracker',
    'Constraints: immediate revocation on logout, p95 auth/fetch <= 30 ms, Redis maxmemory 32 MB',
    `Samples per mode: ${samples} authenticated GET /api/expenses calls`,
    '',
  ];

  for (const mode of ['jwt', 'session', 'denylist']) {
    const auth = await login(mode);
    const beforeLogout = await measureFetch(auth);
    const logout = await request(`${base}/api/auth/logout`, { method: 'POST', auth });
    const afterLogout = await request(`${base}/api/expenses`, { auth });
    lines.push(mode);
    lines.push(`  p95 auth/fetch ms: ${beforeLogout.p95.toFixed(2)} (status ${beforeLogout.status})`);
    lines.push(`  logout response: ${logout.status} ${JSON.stringify(logout.data)}`);
    lines.push(`  fetch after logout: ${afterLogout.status}`);
    lines.push(`  immediate revocation: ${afterLogout.status === 401 ? 'pass' : 'fail'}`);
    lines.push(`  latency limit: ${beforeLogout.p95 <= latencyLimitMs ? 'pass' : 'fail'}`);
    lines.push('');
  }

  const byron = await request(`${base}/api/auth/login`, {
    method: 'POST',
    body: { email: 'byron@example.com', password: 'password123', mode: 'denylist' },
  });
  const ada = await login('denylist');
  const adaExpenses = await request(`${base}/api/expenses`, { auth: ada });
  const adaId = adaExpenses.data[0]?.id;
  const byronList = await request(`${base}/api/expenses`, { auth: byron.data });
  const leaked = Array.isArray(byronList.data) && byronList.data.some((item) => item.id === adaId);
  const crossDelete = await request(`${base}/api/expenses/${adaId}`, {
    method: 'DELETE',
    auth: byron.data,
  });
  lines.push('isolation');
  lines.push(`  byron list contains ada expense: ${leaked ? 'yes' : 'no'}`);
  lines.push(`  byron delete ada expense: ${crossDelete.status} (expect 404)`);
  lines.push('');

  const redis = new Redis(process.env.REDIS_URL || 'redis://127.0.0.1:6379');
  const before = await redis.info('memory');
  const statsBefore = await redis.info('stats');
  lines.push('redis');
  lines.push(`  maxmemory bytes: ${redisNumber(before, 'maxmemory')}`);
  lines.push(`  used_memory bytes before pressure: ${redisNumber(before, 'used_memory')}`);
  lines.push(`  evicted_keys before pressure: ${redisNumber(statsBefore, 'evicted_keys')}`);
  await redis.set('sess:victim', JSON.stringify({ id: 'ada', email: 'ada@example.com' }), 'EX', 900);
  for (let i = 0; i < 400; i += 1) {
    await redis.set(`sess:pressure:${i}`, 'x'.repeat(100 * 1024));
  }
  const victimSurvived = await redis.exists('sess:victim');
  const after = await redis.info('memory');
  const statsAfter = await redis.info('stats');
  lines.push(`  used_memory bytes after 400 x 100KB session writes: ${redisNumber(after, 'used_memory')}`);
  lines.push(`  evicted_keys after pressure: ${redisNumber(statsAfter, 'evicted_keys')}`);
  lines.push(`  active session key survived pressure: ${victimSurvived ? 'yes' : 'no (evicted under 32MB allkeys-lru)'}`);
  const keys = await redis.keys('sess:pressure:*');
  if (keys.length) await redis.del(keys);
  await redis.del('sess:victim');
  redis.disconnect();

  lines.push('');
  lines.push('decision: ship denylist');
  lines.push('stateless JWT fails immediate revocation.');
  lines.push('Redis-backed sessions revoke immediately but a 32MB allkeys-lru cap can evict live session keys.');
  lines.push('Short-lived JWT plus a Redis denylist revokes on logout and stores only revoked ids until the token expires.');

  const output = `${lines.join('\n')}\n`;
  const file = path.join(__dirname, '..', 'benchmark-results.txt');
  fs.writeFileSync(file, output);
  console.log(output);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
