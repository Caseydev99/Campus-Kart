// LOCAL TESTING ONLY. Lets you try CampusKart on your own computer with no Supabase account.
// It answers the same web addresses Supabase does, and prints "emails" in this window instead of sending them.
// Never put this on the internet.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomUUID, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { openDb, runAs } from './db.js';

const PORT = process.env.PORT || 4173;
const SITE = `http://localhost:${PORT}`;
const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const db = await openDb({ dir: join(homedir(), '.campuskart-test-data') }); // outside the project, because OneDrive syncing can corrupt a live database
await db.exec(`create schema if not exists dev;
  create table if not exists dev.sessions (token text primary key, uid uuid);
  create table if not exists dev.links (token text primary key, uid uuid, kind text);
  create table if not exists dev.emails (id serial, recipient text, subject text, link text)`);

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };
class HttpError extends Error { constructor(status, message, code) { super(message); this.status = status; this.code = code; } }

// ── passwords, sessions and "emails" ──
const hash = (pw, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(pw, salt, 32).toString('hex')}`;
const matches = (pw, saved) => timingSafeEqual(Buffer.from(hash(pw, saved.split(':')[0])), Buffer.from(saved));
const one = async (q, p) => (await db.query(q, p)).rows[0];
const publicUser = (u) => ({ id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: u.email_confirmed_at, user_metadata: u.raw_user_meta_data, app_metadata: {}, identities: [{ id: u.id }], created_at: u.created_at });

async function session(u) {
  const part = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const expires_at = Math.floor(Date.now() / 1000) + 604800;
  const token = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ sub: u.id, exp: expires_at, n: randomUUID() })}.local`;
  await db.query('insert into dev.sessions values ($1, $2)', [token, u.id]);
  return { access_token: token, refresh_token: token, token_type: 'bearer', expires_in: 604800, expires_at, user: publicUser(u) };
}
async function email(u, kind, subject) {
  const token = randomUUID();
  const link = `${SITE}/dev/verify?token=${token}`;
  await db.query('insert into dev.links values ($1, $2, $3)', [token, u.id, kind]);
  await db.query('insert into dev.emails (recipient, subject, link) values ($1, $2, $3)', [u.email, subject, link]);
  console.log(`\nEMAIL to ${u.email}: ${subject}\n  ${link}\n`);
}

async function auth(path, url, body, uid) {
  const user = (mail) => one('select * from auth.users where email = lower($1)', [String(mail || '').trim()]);
  if (path === 'signup') {
    const { r } = await one('select public.before_user_created($1::jsonb) r', [JSON.stringify({ user: { email: body.email } })]);
    if (r.error) throw new HttpError(400, r.error.message);
    if (String(body.password).length < 8) throw new HttpError(422, 'Password should be at least 8 characters.', 'weak_password');
    const old = await user(body.email);
    if (old) return { ...publicUser(old), identities: [] }; // like Supabase: does not reveal that the account exists
    const u = await one('insert into auth.users (email, encrypted_password, raw_user_meta_data) values (lower($1), $2, $3) returning *',
      [body.email.trim(), hash(body.password), body.data || {}]);
    if (u.email === 'admin@central.edu.gh') await db.query('update public.profiles set is_admin = true where id = $1', [u.id]); // local test admin
    await email(u, 'signup', 'Confirm your CampusKart email');
    return publicUser(u);
  }
  if (path === 'token') {
    if (url.searchParams.get('grant_type') === 'refresh_token') {
      const u = await one('select u.* from dev.sessions s join auth.users u on u.id = s.uid where token = $1', [body.refresh_token]);
      if (!u) throw new HttpError(400, 'Invalid Refresh Token', 'refresh_token_not_found');
      return session(u);
    }
    const u = await user(body.email);
    if (!u?.encrypted_password || !matches(String(body.password), u.encrypted_password)) throw new HttpError(400, 'Invalid login credentials', 'invalid_credentials');
    if (!u.email_confirmed_at) throw new HttpError(400, 'Email not confirmed', 'email_not_confirmed');
    return session(u);
  }
  if (path === 'recover' || path === 'resend') {
    const u = await user(body.email);
    if (u) await (path === 'recover' ? email(u, 'recovery', 'Reset your CampusKart password') : email(u, 'signup', 'Confirm your CampusKart email'));
    return {};
  }
  if (path === 'logout') return null;
  if (path === 'user') {
    if (!uid) throw new HttpError(401, 'Not logged in');
    if (body?.password) {
      if (body.password.length < 8) throw new HttpError(422, 'Password should be at least 8 characters.', 'weak_password');
      await db.query('update auth.users set encrypted_password = $2 where id = $1', [uid, hash(body.password)]);
    }
    if (body?.email) await db.query('update auth.users set email_change = $2 where id = $1', [uid, body.email]);
    return publicUser(await one('select * from auth.users where id = $1', [uid]));
  }
  throw new HttpError(404, 'Not found');
}

// ── database: turns Supabase-style web requests into SQL, always run with row security on ──
const ident = (s) => { if (!/^[a-z_]+$/.test(s)) throw new HttpError(400, `Bad name ${s}`); return `"${s}"`; };
async function rest(path, method, url, body, uid) {
  if (path.startsWith('rpc/')) {
    const fn = path.slice(4); ident(fn);
    const names = Object.keys(body || {});
    const { rows } = await runAs(db, uid, `select * from public.${fn}(${names.map((n, i) => `${ident(n)} => $${i + 1}`)})`, names.map((n) => body[n]));
    const info = await one(`select proretset as many, prorettype = 'void'::regtype as nothing from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace`, [fn]);
    return info.nothing ? null : info.many ? rows : rows[0][fn];
  }
  const values = [], where = [];
  let order = '', limit = '';
  for (const [key, v] of url.searchParams) {
    if (key === 'select' || key === 'columns') continue;
    if (key === 'order') order = ` order by ${v.split(',').map((o) => { const [c, d] = o.split('.'); return ident(c) + (d === 'desc' ? ' desc' : ''); })}`;
    else if (key === 'limit') limit = ` limit ${Number(v)}`;
    else if (v.startsWith('eq.')) { values.push(v.slice(3)); where.push(`${ident(key)}::text = $${values.length}`); }
    else if (v.startsWith('gt.')) { values.push(Number(v.slice(3))); where.push(`${ident(key)} > $${values.length}`); }
    else if (v.startsWith('in.')) { values.push(v.slice(4, -1).split(',').map((x) => x.replace(/"/g, ''))); where.push(`${ident(key)}::text = any($${values.length})`); }
    else throw new HttpError(400, `Filter not supported locally: ${key}=${v}`);
  }
  const table = `public.${ident(path)}`, cond = where.length ? ` where ${where.join(' and ')}` : '';
  const back = url.searchParams.has('select') ? ' returning *' : '';
  if (method === 'GET') return (await runAs(db, uid, `select * from ${table}${cond}${order}${limit}`, values)).rows;
  if (method === 'DELETE') return (await runAs(db, uid, `delete from ${table}${cond}${back}`, values)).rows;
  const cols = Object.keys(body);
  if (method === 'POST') return (await runAs(db, uid, `insert into ${table} (${cols.map(ident)}) values (${cols.map((_, i) => `$${i + 1}`)})${back}`, cols.map((c) => body[c]))).rows;
  if (method === 'PATCH') {
    const set = cols.map((c, i) => `${ident(c)} = $${values.length + i + 1}`);
    return (await runAs(db, uid, `update ${table} set ${set}${cond}${back}`, [...values, ...cols.map((c) => body[c])])).rows;
  }
  throw new HttpError(405, 'Method not allowed');
}

async function storage(path, method, raw, uid) {
  if (method === 'POST') {
    const name = path.replace(/^object\/photos\//, '');
    const start = raw.indexOf(Buffer.from([0xff, 0xd8, 0xff])); // supabase-js wraps the photo in a form; find where the JPEG starts
    if (start < 0) throw new HttpError(415, 'Only JPEG photos are allowed.');
    if (raw.length > 2097152) throw new HttpError(413, 'Photo is too large.');
    await runAs(db, uid, `insert into storage.objects values ('photos', $1, $2)`, [name, raw.subarray(start)]);
    return { Key: `photos/${name}` };
  }
  if (method === 'DELETE') return (await runAs(db, uid, `delete from storage.objects where name = any($1) returning name`, [JSON.parse(raw).prefixes])).rows;
  throw new HttpError(404, 'Not found');
}

createServer(async (req, res) => {
  const url = new URL(req.url, SITE), path = url.pathname;
  const send = (status, data, type = 'application/json') => {
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
    res.end(type === 'application/json' ? JSON.stringify(data) : data);
  };
  try {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    const body = () => (raw.length ? JSON.parse(raw) : null);
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    const uid = (await one('select uid from dev.sessions where token = $1', [token]))?.uid
      ?? (token.includes('.') ? randomUUID() : undefined); // login from before the test data was deleted: an account that no longer exists

    if (path === '/js/config.js') return send(200, (await readFile(join(PUBLIC, 'js/config.js'), 'utf8'))
      .replace(/SUPABASE_URL = '.*'/, `SUPABASE_URL = '${SITE}'`).replace(/SUPABASE_KEY = '.*'/, `SUPABASE_KEY = 'local'`), TYPES['.js']);
    if (path === '/dev/emails') return send(200, (await db.query('select recipient, subject, link from dev.emails order by id desc limit 20')).rows);
    if (path === '/dev/verify') {
      const l = await one('delete from dev.links where token = $1 returning *', [url.searchParams.get('token')]);
      if (!l) { res.writeHead(302, { Location: '/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired' }); return res.end(); }
      await db.query('update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = $1', [l.uid]);
      const s = await session(await one('select * from auth.users where id = $1', [l.uid]));
      res.writeHead(302, { Location: `/#access_token=${s.access_token}&refresh_token=${s.refresh_token}&expires_in=${s.expires_in}&expires_at=${s.expires_at}&token_type=bearer&type=${l.kind}` });
      return res.end();
    }
    if (path === '/auth/v1/authorize') { res.writeHead(302, { Location: '/#error=server_error&error_description=Google+login+only+works+on+the+live+site,+after+you+set+it+up+in+Supabase.' }); return res.end(); }
    if (path.startsWith('/auth/v1/')) return send(200, await auth(path.slice(9), url, body(), uid));
    if (path.startsWith('/rest/v1/')) return send(200, await rest(path.slice(9), req.method, url, body(), uid));
    if (path.startsWith('/storage/v1/object/public/photos/')) {
      const f = await one('select data from storage.objects where name = $1', [decodeURIComponent(path.slice(33))]);
      return f ? send(200, Buffer.from(f.data), 'image/jpeg') : send(404, { message: 'No photo' });
    }
    if (path.startsWith('/storage/v1/')) return send(200, await storage(decodeURIComponent(path.slice(12)), req.method, raw, uid));

    const file = normalize(join(PUBLIC, path === '/' ? 'index.html' : decodeURIComponent(path)));
    if (!file.startsWith(PUBLIC + sep)) return send(403, 'No', 'text/plain');
    return send(200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream');
  } catch (e) {
    if (e.code === 'ENOENT') return send(404, 'Not found', 'text/plain');
    const status = e.status || (e.code === '42501' ? 403 : 400);
    if (!e.status && !e.code) console.error(e);
    send(status, { message: e.message, msg: e.message, code: e.code, error_code: e.code });
  }
}).listen(PORT, '127.0.0.1', () => console.log(`CampusKart is running at ${SITE}\nTest emails show here and at ${SITE}/dev/emails`));
