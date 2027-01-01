// Messages, Wanted board and the admin page.
import { CATEGORIES } from './config.js';
import { sb, state, go, $, html, icon, money, ago, avatar, photoUrl, SAFETY, empty, loading, toast, ask, call, onSubmit, busy, friendly, options, confirmBox, reportBox } from './lib.js';
import { reviewBox } from './pages-account.js';
import { soldBox, removeItem, block } from './pages-items.js';
import { checkUnread } from './app.js';

// ── Wanted board ──
const notice = (w) => html`<article class="notice"><span class="tile">${icon(w.category)}</span><h3>${w.title}</h3>${w.details && html`<p>${w.details}</p>`}
  <p class="meta">${w.budget !== null && html`<b>Up to ${money(w.budget)}</b>`}${ago(w.created_at)}</p>
  ${w.user_id === state.me.id || state.me.is_admin ? html`<button class="btn light" data-unwant="${w.id}">${w.user_id === state.me.id ? 'Take this down' : 'Remove (admin)'}</button>`
    : html`<button class="btn" data-have="${w.id}" aria-label="I have this: ${w.title}">I have this</button>`}</article>`;
export const noticeStrip = (list) => (list.length
  ? html`<div class="board">${list.map(notice)}<a class="notice new" href="#/wanted/new"><h3>Looking for something?</h3><p>Post a request and let sellers come to you.</p></a></div>`
  : empty('The board is empty', 'Looking for something? Let sellers come to you.', html`<a class="btn" href="#/wanted/new">Post a Wanted request</a>`));

document.addEventListener('click', (event) => {
  const have = event.target.closest('[data-have]'), down = event.target.closest('[data-unwant]');
  if (have) busy(have, async () => go('/chat/' + await call('start_chat', { p_wanted: have.dataset.have })));
  if (down) busy(down, async () => {
    if (!await confirmBox('Take this request down?', 'Take down')) return;
    await ask(sb.from('wanted').delete().eq('id', down.dataset.unwant)); down.closest('.notice').remove(); toast('Request taken down.');
  });
});

export async function wanted(el) {
  el.innerHTML = html`<section><div class="head"><h1>Wanted</h1><a class="btn" href="#/wanted/new">Post a request</a></div><p>Have one of these? Message the student who needs it.</p><div data-list>${loading('lines')}</div></section>`;
  // shortcut: shows the newest 100 requests, add endless scrolling when the board gets busier than that.
  const list = await ask(sb.from('wanted').select('*').order('created_at', { ascending: false }).limit(100));
  $('[data-list]', el).innerHTML = html`<div class="all">${noticeStrip(list)}</div>`;
}

export function wantedForm(el, _, params) {
  el.innerHTML = html`<section class="narrow"><h1>Post a Wanted request</h1><form class="form">
    <label>What do you need?<input name="title" required minlength="3" maxlength="80" value="${params.get('title')}" placeholder="Small fridge"></label>
    <label>Category<select name="category" required><option value="">Choose</option>${options(CATEGORIES)}</select></label>
    <label>Most you would pay, in GH₵ (optional)<input name="budget" type="number" min="0" max="1000000" step="0.01" inputmode="decimal"></label>
    <label>Details (optional)<textarea name="details" maxlength="500" rows="3"></textarea></label><button class="btn wide">Post request</button></form></section>`;
  onSubmit($('form', el), async (v) => {
    await ask(sb.from('wanted').insert({ title: v.title, category: v.category, details: v.details, budget: v.budget ? Number(v.budget) : null }));
    toast('Your request is on the board.'); go('/wanted');
  });
}

// ── Messages ──
export async function chats(el) {
  el.innerHTML = html`<section><h1>Messages</h1><div data-list>${loading('lines')}</div></section>`;
  const list = (await call('my_chats')).filter((c) => c.last_body || c.is_seller === false);
  $('[data-list]', el).innerHTML = list.length ? html`<ul class="list chats">${list.map((c) => html`<li><a href="#/chat/${c.id}">
      ${avatar({ avatar: c.other_avatar, display_name: c.other_name })}<div><strong>${c.other_name}</strong><p class="about">${c.title}</p><p class="last">${c.last_body || 'No messages yet'}</p></div>
      <div class="side"><small>${ago(c.last_at)}</small>${c.unread > 0 && html`<span class="badge" aria-label="${c.unread} unread">${c.unread}</span>`}</div></a></li>`)}</ul>`
    : empty('No messages yet', 'Find something you like and tap Message Seller.', html`<a class="btn" href="#/">Browse items</a>`);
}

export async function chat(el, id) {
  el.innerHTML = loading('lines');
  const c = (await call('my_chats')).find((x) => x.id === id);
  if (!c) { el.innerHTML = empty('Chat not found', 'It may belong to another account.', html`<a class="btn" href="#/chats">Your messages</a>`); return; }
  el.innerHTML = html`<section class="chat"><header><a class="who" href="#/seller/${c.other_id}">${avatar({ avatar: c.other_avatar, display_name: c.other_name })}<div><h1>${c.other_name}</h1><p>${c.title}${c.item_status === 'sold' && html` <span class="sold">Sold</span>`}</p></div></a>
      <div class="row">${c.is_seller && c.item_status === 'available' && html`<button class="btn light" data-sold>Mark as sold</button>`}${c.can_review && html`<button class="btn" data-review>Leave a review</button>`}
      ${c.item_status === 'available' && html`<a class="btn light" href="#/item/${c.item_id}">View item</a>`}<button class="btn light" data-block>Block</button><button class="btn report" data-report>Report</button></div></header>
    ${SAFETY}<div class="messages" role="log" aria-label="Messages"></div>
    <form class="send"><textarea name="body" rows="1" required maxlength="1000" placeholder="Write a message" aria-label="Message"></textarea><button class="btn">Send</button></form></section>`;
  const log = $('.messages', el), form = $('.send', el), again = () => chat(el, id);
  const on = (selector, work) => { const b = $(selector, el); if (b) b.onclick = () => busy(b, work); };
  on('[data-sold]', () => soldBox({ id: c.item_id, name: c.title }, again));
  on('[data-review]', async () => reviewBox(c.item_id, again));
  on('[data-block]', () => block(c.other_id, c.other_name));
  on('[data-report]', async () => reportBox({ user: c.other_id, name: c.other_name }));

  let last = 0, working = null;
  const load = () => (working ??= (async () => {
    const query = sb.from('messages').select('*').eq('chat_id', id);
    // First visit: the newest 200. After that, only what is new.
    const rows = last ? await ask(query.gt('id', last).order('id')) : (await ask(query.order('id', { ascending: false }).limit(200))).reverse();
    if (!rows.length) { if (!last) log.innerHTML = html`<p class="hint">Say hello. Ask about the condition, the price and where to meet.</p>`; return; }
    if (!last) log.innerHTML = '';
    last = rows.at(-1).id;
    log.insertAdjacentHTML('beforeend', html`${rows.map((m) => html`<div class="msg ${m.sender_id === state.me.id && 'mine'}"><p>${m.body}</p><small>${ago(m.created_at)}</small></div>`)}`);
    log.scrollTop = log.scrollHeight;
    if (rows.some((m) => m.sender_id !== state.me.id)) { await call('mark_read', { p_chat: id }); checkUnread(true); }
  })().finally(() => { working = null; }));
  await load();
  // shortcut: checks for new messages every 4 seconds, switch to Supabase Realtime if hundreds chat at once.
  const timer = setInterval(() => {
    if (!el.isConnected || !log.isConnected) clearInterval(timer);
    else if (!document.hidden) load().catch(() => {}); // offline for a moment: the next try will catch up
  }, 4000);

  form.body.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) { e.preventDefault(); form.requestSubmit(); } };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const body = form.body.value.trim(); if (!body) return;
    const button = $('button', form); button.disabled = true;
    try { await ask(sb.from('messages').insert({ chat_id: id, body })); form.body.value = ''; if (working) await working; await load(); }
    catch (err) { toast(friendly(err), 'error'); } // the text stays in the box so nothing is lost
    button.disabled = false; form.body.focus();
  };
}

// ── Admin ── The database refuses these requests for anyone who is not an admin.
const TABS = { reports: 'Reports', users: 'Users', items: 'Items', wanted: 'Wanted' };
export async function admin(el, tab = 'reports') {
  if (!state.me.is_admin) { el.innerHTML = empty('Admins only', 'You do not have access to this page.', html`<a class="btn" href="#/">Go home</a>`); return; }
  el.innerHTML = html`<section><h1>Admin</h1><nav class="subnav" aria-label="Admin pages">${Object.entries(TABS).map(([k, t]) => html`<a href="#/admin/${k}" ${k === tab && html`aria-current="page"`}>${t}</a>`)}</nav><div data-box>${loading('lines')}</div></section>`;
  const box = $('[data-box]', el), again = () => admin(el, tab);
  const each = (key, work) => box.querySelectorAll(`[data-${key}]`).forEach((b) => { b.onclick = () => busy(b, () => work(b.dataset[key])); });
  const filter = (placeholder) => html`<input class="filter" type="search" placeholder="${placeholder}" aria-label="${placeholder}">`;
  const wireFilter = () => { $('.filter', box).oninput = (e) => box.querySelectorAll('.list > li').forEach((li) => { li.hidden = !li.textContent.toLowerCase().includes(e.target.value.toLowerCase()); }); };
  const suspend = async (users, id, on) => {
    const u = users.find((x) => x.id === id);
    if (on && !await confirmBox(`Suspend ${u.display_name}? Their items will be hidden and they cannot use the site.`, 'Suspend')) return;
    await call('set_suspended', { p_user: id, p_suspended: on }); toast(on ? 'Account suspended.' : 'Account restored.'); again();
  };
  const suspendButton = (u) => u && u.id !== state.me.id && (u.suspended ? html`<button class="btn light" data-restore="${u.id}">Restore account</button>` : html`<button class="btn" data-suspend="${u.id}">Suspend</button>`);

  if (tab === 'users') {
    const users = await call('admin_users');
    box.innerHTML = html`${filter('Find a user by name or email')}<ul class="list">${users.map((u) => html`<li><div><strong><a href="#/seller/${u.id}">${u.display_name}</a></strong><p>${u.email}</p>
      <small>${u.is_admin ? 'Admin' : u.is_seller ? 'Seller' : 'Buyer'}, ${u.items} items, joined ${ago(u.created_at)}</small></div>${u.suspended && html`<span class="sold">Suspended</span>`}${suspendButton(u)}</li>`)}</ul>`;
    wireFilter();
    each('suspend', (id) => suspend(users, id, true)); each('restore', (id) => suspend(users, id, false));
  } else if (tab === 'items') {
    const items = await ask(sb.from('items').select('*').order('created_at', { ascending: false }).limit(500));
    box.innerHTML = items.length ? html`${filter('Find an item')}<ul class="list">${items.map((i) => html`<li><img src="${photoUrl(i.photos[0], true)}" alt="" loading="lazy"><div><strong><a href="#/item/${i.id}">${i.name}</a></strong><p>${money(i.price)}</p><small>${i.category}, ${i.status}, ${ago(i.created_at)}</small></div><button class="btn" data-remove="${i.id}">Remove</button></li>`)}</ul>` : empty('No items', 'Nothing has been posted yet.');
    if (items.length) wireFilter();
    each('remove', async (id) => { if (await removeItem(items.find((i) => i.id === id))) again(); });
  } else if (tab === 'wanted') {
    const list = await ask(sb.from('wanted').select('*').order('created_at', { ascending: false }).limit(500));
    box.innerHTML = list.length ? html`<div class="all"><div class="board">${list.map(notice)}</div></div>` : empty('No requests', 'The Wanted board is empty.');
  } else {
    const [reports, users] = await Promise.all([ask(sb.from('reports').select('*').order('created_at', { ascending: false }).limit(200)), call('admin_users')]);
    const person = (id) => users.find((u) => u.id === id);
    reports.sort((a, b) => a.resolved - b.resolved);
    box.innerHTML = reports.length ? html`<ul class="list">${reports.map((r) => html`<li class="${r.resolved && 'done'}"><div><strong>${r.reason}</strong><p>${r.item_name ? html`Item: ${r.item_id ? html`<a href="#/item/${r.item_id}">${r.item_name}</a>` : `${r.item_name} (deleted)`}, by ` : 'Student: '}<a href="#/seller/${r.user_id}">${person(r.user_id)?.display_name}</a></p>
        ${r.details && html`<p class="text">${r.details}</p>`}<small>Reported by ${person(r.reporter_id)?.display_name || 'a deleted account'}, ${ago(r.created_at)}</small></div>
        <div class="row">${r.item_id && html`<button class="btn" data-remove="${r.item_id}">Remove item</button>`}${suspendButton(person(r.user_id))}<button class="btn light" data-done="${r.id}">${r.resolved ? 'Reopen' : 'Mark as handled'}</button></div></li>`)}</ul>` : empty('No reports', 'Nothing needs your attention.');
    each('suspend', (id) => suspend(users, id, true)); each('restore', (id) => suspend(users, id, false));
    each('done', async (id) => { await ask(sb.from('reports').update({ resolved: !reports.find((r) => r.id === id).resolved }).eq('id', id)); again(); });
    each('remove', async (id) => { const i = await ask(sb.from('items').select('*').eq('id', id).maybeSingle()); if (i && await removeItem(i)) again(); });
  }
}
