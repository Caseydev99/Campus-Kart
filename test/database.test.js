// Tries to break the rules in supabase/1-setup.sql. Run with: npm test
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { openDb, runAs } from '../dev/db.js';

let db, ama, kofi, esi, boss, unverified, item;
const as = async (uid, q, p) => (await runAs(db, uid, q, p)).rows;
const fails = (uid, q, p, why) => assert.rejects(as(uid, q, p), why);
const user = async (name, verified = true) => (await db.query(
  `insert into auth.users (email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3) returning id`,
  [`${name}@central.edu.gh`, verified ? new Date() : null, { full_name: name }])).rows[0].id;
const post = async (uid, name, more = {}) => {
  const v = { category: 'Hostel Items', price: 100, condition: 'Good', description: 'Works well, collect at hostel.', location: 'Miotso', photo: `${uid}/a.jpg`, ...more };
  await as(uid, `insert into items (name, category, price, condition, description, location, photos) values ($1,$2,$3,$4,$5,$6,$7)`,
    [name, v.category, v.price, v.condition, v.description, v.location, [v.photo]]);
  return (await db.query('select id from items where name = $1', [name])).rows[0].id;
};
const search = (uid, q, more = '') => as(uid, `select name from search_items(q => $1, sort => 'best'${more})`, [q]).then((r) => r.map((x) => x.name));

before(async () => {
  db = await openDb({ samples: false });
  [ama, kofi, esi, boss, unverified] = [await user('ama'), await user('kofi'), await user('esi'), await user('boss'), await user('newbie', false)];
  await db.query('update profiles set is_admin = true where id = $1', [boss]);
  await as(ama, `update profiles set is_seller = true, phone = '233241234567', location = 'Miotso', sells = 'Kitchen things' where id = $1`, [ama]);
  item = await post(ama, 'Rice cooker');
});

test('only exact @central.edu.gh emails can have an account', async () => {
  for (const bad of ['a@gmail.com', 'a@st.central.edu.gh', 'a@central.edu.gh.evil.com', 'a@b@central.edu.gh', 'a@centralxedu.gh', null])
    await assert.rejects(db.query('insert into auth.users (email) values ($1)', [bad]), /school email/, String(bad));
  await assert.rejects(db.query(`update auth.users set email = 'x@gmail.com' where id = $1`, [ama]), /school email/);
  await assert.rejects(db.query(`update auth.users set email_change = 'x@gmail.com' where id = $1`, [ama]), /school email/);
  const hook = (e) => db.query('select before_user_created($1::jsonb) r', [JSON.stringify({ user: { email: e } })]).then((r) => r.rows[0].r);
  assert.match((await hook('a@gmail.com')).error.message, /school email/);
  assert.deepEqual(await hook('Ama@Central.edu.gh'), {});
});

test('visitors and unverified users see nothing and can post nothing', async () => {
  await fails(null, 'select * from items', [], /permission denied/);
  await fails(null, 'select * from profiles', [], /permission denied/);
  await fails(null, 'select * from search_items()', [], /permission denied/);
  assert.equal((await as(unverified, 'select * from items')).length, 0);
  assert.equal((await as(unverified, 'select * from profiles')).length, 1, 'only their own');
  await fails(unverified, `insert into wanted (title, category) values ('A fan', 'Other')`, [], /row-level security/);
  await fails(unverified, 'select start_chat(p_item => $1)', [item], /verify/);
});

test('users cannot promote themselves or touch other people\'s things', async () => {
  await fails(kofi, 'update profiles set is_admin = true where id = $1', [kofi], /permission denied/);
  await fails(kofi, 'update profiles set suspended = false', [], /permission denied/);
  await fails(ama, `update items set status = 'sold' where id = $1`, [item], /permission denied/);
  assert.equal((await as(kofi, `update items set price = 1 where id = $1 returning id`, [item])).length, 0);
  assert.equal((await as(kofi, `delete from items where id = $1 returning id`, [item])).length, 0);
  await as(kofi, `update profiles set display_name = 'Hacked' where id = $1`, [ama]);
  assert.equal((await as(kofi, 'select display_name from profiles where id = $1', [ama]))[0].display_name, 'ama');
  await fails(kofi, 'select * from admin_users()', [], /Admins only/);
  await fails(kofi, 'select set_suspended($1, true)', [ama], /Admins only/);
  await fails(kofi, 'select * from item_views', [], /permission denied/);
});

test('posting rules: seller only, own photos, valid fields, nothing banned', async () => {
  await fails(kofi, `insert into items (name, category, price, condition, description, location, photos) values ('Old chair','Other',5,'Good','A chair with four legs','Miotso',array['${kofi}/a.jpg'])`, [], /row-level security/);
  await assert.rejects(post(ama, 'Stolen photo chair', { description: 'A chair with four legs', photo: `${kofi}/a.jpg` }), /banned|own photos/);
  await assert.rejects(post(ama, 'Nice chair', { photo: 'https://evil.example/track.jpg' }), /own photos/);
  await assert.rejects(post(ama, 'Cold beer'), /banned/);
  await assert.rejects(post(ama, 'Notes', { description: 'Leaked exam questions for level 200' }), /banned/);
  await assert.rejects(post(ama, 'Negative', { price: -5 }), /check constraint/);
  await as(kofi, `update profiles set is_seller = true where id = $1`, [kofi]).then(() => assert.fail('no details'), (e) => assert.match(e.message, /seller_details/));
});

test('search copes with spelling mistakes and applies filters', async () => {
  await post(ama, 'iPhone 12 charger', { category: 'Phones & Laptops', price: 60, condition: 'New' });
  await post(ama, 'HP laptop 8GB', { category: 'Phones & Laptops', price: 2500 });
  await post(ama, 'Blue sneakers', { category: 'Fashion', price: 180 });
  assert.deepEqual(await search(kofi, 'labtop'), ['HP laptop 8GB']);
  assert.deepEqual(await search(kofi, 'iphnoe'), ['iPhone 12 charger']);
  assert.deepEqual(await search(kofi, 'sneekers'), ['Blue sneakers']);
  assert.deepEqual(await search(kofi, 'rice coker'), ['Rice cooker']);
  await post(ama, 'JBL speaker', { category: 'Other', price: 300 });
  assert.deepEqual(await search(kofi, 'speaker'), ['JBL speaker'], 'not sneakers');
  assert.deepEqual(await search(kofi, 'helicopter'), []);
  assert.deepEqual(await search(kofi, '%_'), []);
  assert.deepEqual(await search(kofi, '', `, cat => 'Phones & Laptops', max_price => 100`), ['iPhone 12 charger']);
  assert.deepEqual((await as(kofi, `select name from search_items(sort => 'low')`)).map((r) => r.name), ['iPhone 12 charger', 'Rice cooker', 'Blue sneakers', 'JBL speaker', 'HP laptop 8GB']);
  const page = (off) => as(kofi, `select id from search_items(seed => 'x', lim => 2, off => ${off})`);
  assert.equal(new Set([...await page(0), ...await page(2)].map((r) => r.id)).size, 4, 'scrolling never repeats an item');
});

test('views count people, not refreshes, and sellers see the totals', async () => {
  for (const u of [kofi, kofi, esi, ama]) await as(u, 'select record_view($1)', [item]);
  await as(kofi, 'insert into saves (item_id) values ($1)', [item]);
  const mine = (await as(ama, 'select * from my_items()')).find((i) => i.id === item);
  assert.equal(Number(mine.views), 2); assert.equal(Number(mine.saves), 1);
  assert.equal((await as(esi, 'select * from saves')).length, 0);
});

test('chat is private, sold flow picks the buyer, only the buyer reviews once', async () => {
  const chat = (await as(kofi, 'select start_chat(p_item => $1) id', [item]))[0].id;
  assert.equal((await as(kofi, 'select start_chat(p_item => $1) id', [item]))[0].id, chat, 'same chat re-opens');
  await as(kofi, `insert into messages (chat_id, body) values ($1, 'Is it available?')`, [chat]);
  assert.equal(Number((await as(ama, 'select unread_count() n'))[0].n), 1);
  await as(ama, 'select mark_read($1)', [chat]);
  assert.equal(Number((await as(ama, 'select unread_count() n'))[0].n), 0);
  for (const nosy of [esi, boss]) assert.equal((await as(nosy, 'select * from messages')).length, 0);
  await fails(esi, `insert into messages (chat_id, body) values ($1, 'hi')`, [chat], /row-level security/);
  await fails(ama, 'select start_chat(p_item => $1)', [item], /own item/);

  await fails(kofi, 'select mark_sold($1, $2)', [item, kofi], /buyer who messaged|not yours/);
  await fails(ama, 'select mark_sold($1, $2)', [item, esi], /buyer who messaged/);
  await fails(kofi, 'select leave_review($1, 5)', [item], /Only the buyer/);
  await as(ama, 'select mark_sold($1, $2)', [item, kofi]);
  assert.ok(!(await search(esi, 'rice')).includes('Rice cooker'));
  assert.equal((await as(esi, 'select * from items where id = $1', [item])).length, 0);
  await fails(esi, 'select leave_review($1, 1)', [item], /Only the buyer/);
  await fails(kofi, 'select leave_review($1, 9)', [item], /check constraint/);
  await as(kofi, `select leave_review($1, 2, 'Lid was broken')`, [item]);
  await fails(kofi, 'select leave_review($1, 5)', [item], /already/);
  await as(ama, 'delete from items where id = $1', [item]);
  assert.equal(Number((await as(esi, 'select * from seller_rating($1)', [ama]))[0].average), 2, 'deleting the item keeps the bad review');
  assert.equal((await as(kofi, 'select title from my_chats()'))[0].title, 'Rice cooker');
});

test('wanted posts, blocking, reports, suspension', async () => {
  await as(esi, `insert into wanted (title, category, budget) values ('Standing fan', 'Hostel Items', 150)`);
  const w = (await as(ama, 'select * from wanted'))[0];
  const chat = (await as(ama, 'select start_chat(p_wanted => $1) id', [w.id]))[0].id;
  await as(ama, `insert into messages (chat_id, body) values ($1, 'I have one')`, [chat]);
  assert.equal((await as(ama, 'delete from wanted where id = $1 returning id', [w.id])).length, 0);

  await as(esi, 'insert into blocks (blocked_id) values ($1)', [ama]);
  await fails(ama, `insert into messages (chat_id, body) values ($1, 'hello??')`, [chat], /row-level security/);
  assert.deepEqual(await search(esi, 'laptop'), []);
  assert.equal((await as(ama, 'select * from profiles where id = $1', [esi])).length, 0, 'blocked person loses access to phone number');
  assert.equal((await as(ama, 'select * from blocks')).length, 0, 'and is not told who blocked them');
  await as(esi, 'delete from blocks where blocked_id = $1', [ama]);

  const sneakers = (await db.query(`select id from items where name = 'Blue sneakers'`)).rows[0].id;
  await as(kofi, `select send_report('Fake goods', 'logo is wrong', p_item => $1)`, [sneakers]);
  assert.equal((await as(kofi, 'select * from reports')).length, 0);
  assert.equal((await as(boss, 'select * from reports'))[0].user_id, ama);
  await as(boss, 'select set_suspended($1, true)', [ama]);
  assert.deepEqual(await search(kofi, ''), [], 'suspended seller\'s items vanish');
  await assert.rejects(post(ama, 'Another chair'), /row-level security/);
  assert.equal((await as(boss, 'delete from items where id = $1 returning id', [sneakers])).length, 1);
  await as(boss, 'select set_suspended($1, false)', [ama]);
  assert.ok((await as(boss, 'select * from admin_users()')).length === 5);
});

test('photos: upload and delete only in your own folder', async () => {
  const up = (uid, name) => as(uid, `insert into storage.objects values ('photos', $1, '')`, [name]);
  await up(ama, `${ama}/x.jpg`);
  await fails(kofi, `insert into storage.objects values ('photos', $1, '')`, [`${ama}/y.jpg`], /row-level security/);
  await fails(unverified, `insert into storage.objects values ('photos', $1, '')`, [`${unverified}/y.jpg`], /row-level security/);
  assert.equal((await as(kofi, 'delete from storage.objects returning name')).length, 0);
});

test('sample data loads and deletes cleanly without touching real users', async () => {
  const { readFileSync } = await import('node:fs');
  const run = (f) => db.exec(readFileSync(new URL(`../supabase/${f}`, import.meta.url), 'utf8'));
  const count = async () => (await db.query('select (select count(*) from profiles)::int p, (select count(*) from items)::int i, (select count(*) from wanted)::int w')).rows[0];
  const start = await count();
  await run('2-sample-data.sql');
  assert.ok((await count()).i >= start.i + 12);
  await run('3-delete-sample-data.sql');
  assert.deepEqual(await count(), start);
});
