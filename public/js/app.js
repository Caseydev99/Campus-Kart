// Starts the site: works out who is logged in, decides which page to show, and runs the top bar and menu.
import { sb, configured, state, go, $, html, icon, toast, call, ask, friendly, empty } from './lib.js';
import * as account from './pages-account.js';
import * as items from './pages-items.js';
import * as talk from './pages-talk.js';

// Web address (after the #) → page. ":id" parts are passed to the page.
const PUBLIC = { welcome: account.welcome, signup: account.signup, login: account.login, forgot: account.forgot, rules: account.rules };
const PAGES = {
  '': items.home, search: items.search, item: items.item, seller: items.seller, sell: items.dashboard, post: (el) => items.itemForm(el), edit: items.itemForm,
  wanted: (el, id, params) => (id === 'new' ? talk.wantedForm(el, id, params) : talk.wanted(el)), chats: talk.chats, chat: talk.chat,
  profile: account.profile, setup: account.setup, start: account.start, reset: account.reset, admin: talk.admin, ...PUBLIC,
};

export async function refreshMe() {
  const { data: { session } } = await sb.auth.getSession();
  state.email = session?.user.email || '';
  state.me = session ? await ask(sb.from('profiles').select('*').eq('id', session.user.id).maybeSingle()) : null;
  drawMenu();
}

const MENU = [['', 'Home', 'home'], ['search', 'Search', 'search'], ['sell', 'Sell', 'sell'], ['chats', 'Messages', 'chat'], ['profile', 'Profile', 'user']];
function drawMenu() {
  const show = !!state.me?.onboarded && !state.me.suspended;
  $('#menu').hidden = $('#search').hidden = !show;
  document.body.classList.toggle('inside', show);
  $('#menu').innerHTML = html`${MENU.map(([path, label, pic]) => html`<a href="#/${path}" data-page="${path}">${icon(pic)}<span>${label}</span></a>`)}`;
}

async function route() {
  const [path, query] = location.hash.slice(2).split('?');
  const [name, id] = path.split('/').map(decodeURIComponent);
  const params = new URLSearchParams(query);
  const me = state.me;
  let page = PAGES[name] || ((el) => { el.innerHTML = empty('Page not found', 'That link does not go anywhere.', html`<a class="btn" href="#/">Go home</a>`); });
  if (!me && !PUBLIC[name]) page = account.welcome;
  else if (me?.suspended) page = account.suspended;
  else if (me && !me.onboarded && !['setup', 'rules', 'reset'].includes(name)) page = account.start;
  else if (me?.onboarded && ['welcome', 'login', 'signup', 'start', 'forgot'].includes(name)) { go('/'); return; }

  document.querySelectorAll('dialog').forEach((d) => d.close());
  hideSuggestions();
  document.querySelectorAll('#menu a').forEach((a) => (a.dataset.page === name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  $('#search').q.value = name === 'search' ? params.get('q') || '' : '';
  // Each page gets its own fresh box, so a slow page cannot draw over the one you moved on to.
  const el = document.createElement('div');
  el.className = `page page-${name || 'home'}`;
  $('#main').replaceChildren(el);
  window.scrollTo(0, 0);
  try { await page(el, id, params); } catch (e) {
    console.error(e);
    el.innerHTML = empty('This page did not load', friendly(e), html`<button class="btn" data-retry>Try again</button>`);
    $('[data-retry]', el).onclick = route;
  }
}

// ── Search box with suggestions ──
const form = $('#search'), list = $('#suggest');
let typing, latest = 0;
function hideSuggestions() { clearTimeout(typing); latest += 1; list.hidden = true; }
$('button', form).innerHTML = icon('search');
form.q.oninput = () => {
  hideSuggestions();
  const text = form.q.value.trim(), mine = latest;
  if (text.length < 2) return;
  typing = setTimeout(async () => { // wait until typing pauses, to save data
    try {
      const found = await items.suggestions(text);
      if (mine !== latest) return;
      list.innerHTML = found; list.hidden = !list.childElementCount;
    } catch { /* suggestions are a bonus; the search itself will show any error */ }
  }, 250);
};
form.onsubmit = (e) => { e.preventDefault(); hideSuggestions(); form.q.blur(); go('/search?q=' + encodeURIComponent(form.q.value.trim())); };
form.onkeydown = (e) => { if (e.key === 'Escape') hideSuggestions(); };
document.addEventListener('click', (e) => { if (!form.contains(e.target)) hideSuggestions(); });
$('#menu').addEventListener('click', (e) => { if (e.target.closest('[data-page=search]')) setTimeout(() => form.q.focus(), 50); });

// ── New message notifications ── A number on the menu and browser tab, plus a pop-up line.
let unread = 0;
export async function checkUnread(quiet) {
  if (!state.me?.onboarded || document.hidden) return;
  try {
    const n = Number(await call('unread_count'));
    if (n > unread && !quiet && !location.hash.startsWith('#/chat')) toast(`You have ${n} new message${n > 1 ? 's' : ''}.`);
    unread = n;
  } catch { return; } // offline: try again next time
  document.title = unread ? `(${unread}) CampusKart` : 'CampusKart';
  $('[data-page=chats] .badge')?.remove();
  if (unread) $('[data-page=chats]').insertAdjacentHTML('beforeend', html`<b class="badge" aria-label="${unread} unread">${unread}</b>`);
}

// ── Start ──
if (!configured) $('#main').innerHTML = empty('Almost there', 'Add your Supabase address and key in public/js/config.js. The steps are in README.md.');
else {
  const arrived = new URLSearchParams(location.hash.slice(1)); // links from emails and Google come back with details here
  try {
    await refreshMe();
    if (arrived.get('type') === 'recovery' && state.me) history.replaceState(null, '', '#/reset');
    else if (arrived.has('error_description')) { history.replaceState(null, '', '#/login'); toast(friendly({ message: arrived.get('error_description') }), 'error'); }
    else if (!location.hash.startsWith('#/')) history.replaceState(null, '', '#/');
    window.addEventListener('hashchange', route);
    await route();
    checkUnread();
    setInterval(checkUnread, 20000);
    document.addEventListener('visibilitychange', () => checkUnread());
  } catch (e) {
    $('#main').innerHTML = empty('CampusKart did not load', friendly(e), html`<button class="btn" onclick="location.reload()">Try again</button>`);
  }
}
