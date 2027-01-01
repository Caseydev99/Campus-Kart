// Shared tools used by every page: the database connection, safe HTML, messages, pop-ups, forms and photos.
import { SUPABASE_URL, SUPABASE_KEY, LOCATIONS } from './config.js';

export const configured = SUPABASE_URL.startsWith('http');
export const sb = configured ? window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY) : null;
export const state = { me: null, email: '' }; // me = the logged-in person's profile

export const go = (path) => {
  if (location.hash === '#' + path) window.dispatchEvent(new Event('hashchange')); // already there: redraw the page
  else location.hash = '#' + path;
};
export const $ = (selector, root = document) => root.querySelector(selector);

// ── Safe HTML ── Anything put inside html`${...}` is escaped, so a user cannot inject code through a name or message.
class Safe { constructor(text) { this.text = text; } toString() { return this.text; } }
const escape = (v) => (v instanceof Safe ? v.text
  : Array.isArray(v) ? v.map(escape).join('')
  : v === null || v === undefined || v === false ? ''
  : String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`));
export const html = (parts, ...values) => new Safe(parts.reduce((out, part, i) => out + escape(values[i - 1]) + part));

const ICONS = {
  home: '<path d="M3 11 12 4l9 7v9h-6v-6H9v6H3z"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.500"/><path d="m15.500 15.500 5.500 5.500"/>',
  sell: '<path d="M9 4h12v16H9l-6-8z"/><path d="M15 9v6M12 12h6"/>',
  chat: '<path d="M3 4h18v13H10l-5 4v-4H3z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-5 3-7 8-7s8 2 8 7"/>',
  heart: '<path d="M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6z"/>',
  next: '<path d="m9 5 7 7-7 7"/>',
  back: '<path d="m15 5-7 7 7 7"/>',
  pin: '<path d="M12 21s7-6.500 7-11.500a7 7 0 0 0-14 0C5 14.500 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  shield: '<path d="M12 3 5 6v5c0 5 3 8 7 10 4-2 7-5 7-10V6z"/><path d="m9 11.500 2.200 2.200L15 10"/>',
  'Phones & Laptops': '<rect x="7" y="3" width="10" height="18" rx="2.500"/><path d="M11 17.500h2"/>',
  Books: '<path d="M12 6.500C10 5 7 4.500 3.500 4.500v13c3.500 0 6.500.500 8.500 2 2-1.500 5-2 8.500-2v-13C17 4.500 14 5 12 6.500zM12 6.500v13"/>',
  Fashion: '<path d="M8.500 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5.500-3a3.500 3.500 0 0 1-7 0z"/>',
  'Hostel Items': '<path d="M3 5v14M3 16h18v3M21 16v-3a3 3 0 0 0-3-3h-7v6"/><circle cx="7" cy="11.500" r="1.800"/>',
  Food: '<path d="M3.500 11h17a8.500 8.500 0 0 1-5 7.700V20h-7v-1.300A8.500 8.500 0 0 1 3.500 11zM9 7.500c-1-1.500 1-2 0-3.500M14 7.500c-1-1.500 1-2 0-3.500"/>',
  Beauty: '<path d="M8 11h8v8a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2zM10 11V7h4v4M10 7l4-3.500V7"/>',
  Services: '<path d="M14.500 6.500a4.500 4.500 0 0 1 5.800-1.200l-3 3 .400 2 2 .400 2-2a4.500 4.500 0 0 1-6.200 4.800L8 21a2.100 2.100 0 0 1-3-3l7.500-7.500a4.500 4.500 0 0 1 2-4z" transform="translate(-1.500 -.5)"/>',
  Other: '<rect x="4" y="4" width="6.500" height="6.500" rx="2"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="2"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="2"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="2"/>',
};
export const icon = (name) => new Safe(`<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`);

// ── Showing things ──
export const money = (n) => 'GH₵ ' + Number(n).toLocaleString('en-GH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
export function ago(date) {
  const mins = Math.round((Date.now() - new Date(date)) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`;
  if (mins < 43200) { const d = Math.round(mins / 1440); return d === 1 ? 'yesterday' : `${d} days ago`; }
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const photoUrl = (path, small) => (path?.startsWith('http') ? path // sample items link to outside photos
  : `${SUPABASE_URL}/storage/v1/object/public/photos/${small ? path.replace('.jpg', '_t.jpg') : path}`);
export const avatar = (p) => (p.avatar
  ? html`<img class="avatar" src="${photoUrl(p.avatar, true)}" alt="" loading="lazy">`
  : html`<span class="avatar" aria-hidden="true">${p.display_name.replace(/^Sample: /, '')[0].toUpperCase()}</span>`);
export const stars = (n) => html`<span class="stars" role="img" aria-label="${n} out of 5 stars">${'★'.repeat(Math.round(n))}${'☆'.repeat(5 - Math.round(n))}</span>`;
export const SAFETY = html`<p class="safety">${icon('shield')}Meet in a public place on campus and check the item before you pay.</p>`;
export const empty = (title, text, action = '') => html`<div class="empty"><h2>${title}</h2><p>${text}</p>${action}</div>`;
export const loading = (kind = 'cards') => (kind === 'cards'
  ? html`<div class="grid" aria-label="Loading">${Array(8).fill(html`<div class="card ghost"><div class="photo"></div><p></p><p></p></div>`)}</div>`
  : html`<div class="lines" aria-label="Loading"><p></p><p></p><p></p></div>`);

let toastTimer;
export function toast(text, kind = 'success') {
  const box = $('#toast');
  box.className = kind; box.textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.className = ''; box.textContent = ''; }, 4500);
}

// ── Talking to the database ──
// Turns technical errors into sentences a student can act on.
const MESSAGES = [
  [/invalid login credentials/i, 'That email or password is not right. Please try again.'],
  [/email not confirmed/i, 'Please verify your email first. Open the link we sent you.'],
  [/failed to fetch|networkerror|load failed/i, 'No internet connection. Check your data or Wi-Fi and try again.'],
  [/rate limit|only request this after|too many/i, 'Too many tries. Please wait a few minutes and try again.'],
  [/database error saving new user/i, 'Please use your school email (@central.edu.gh) to join.'],
  [/should be different from the old/i, 'Choose a password you have not used here before.'],
  [/row-level security/i, 'You cannot do that. The other person may have blocked you, or your account is limited.'],
  [/check constraint|violates|invalid input/i, 'Some details are not right. Please check the form and try again.'],
  [/link is invalid or has expired/i, 'That link has expired or was already used. Please ask for a new one.'],
];
export const friendly = (e) => MESSAGES.find(([pattern]) => pattern.test(e.message))?.[1] || e.message || 'Something went wrong. Please try again.';
export async function ask(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
export const call = (name, args) => ask(sb.rpc(name, args));

// ── Forms and buttons ── Locks the button while working, and shows any error.
export async function busy(button, work) {
  button.disabled = true;
  try { return await work(); } catch (e) { toast(friendly(e), 'error'); } finally { button.disabled = false; }
}
export function onSubmit(form, work) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const button = $('button:not([type=button])', form);
    let box = $('.form-error', form);
    if (!box) { box = Object.assign(document.createElement('p'), { className: 'form-error' }); box.setAttribute('role', 'alert'); button.before(box); }
    box.textContent = '';
    const label = button.textContent;
    button.disabled = true; button.textContent = 'Please wait…';
    const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]));
    try { await work(values); } catch (e) { box.textContent = friendly(e); } finally { button.disabled = false; button.textContent = label; }
  });
}
export const options = (list, chosen) => list.map((o) => html`<option ${o === chosen && new Safe('selected')}>${o}</option>`);
export const locationInput = (value = '', required = true) => html`
  <input name="location" list="places" value="${value}" ${required && new Safe('required minlength="2"')} maxlength="60" placeholder="Campus or hostel name">
  <datalist id="places">${LOCATIONS.map((l) => html`<option value="${l}">`)}</datalist>`;

// Accepts 024 123 4567, +233 24 123 4567 or 233241234567 and saves one format.
export function cleanPhone(text) {
  const digits = text.replace(/\D/g, '').replace(/^0(?=\d{9}$)/, '233');
  if (!/^233\d{9}$/.test(digits)) throw new Error('Enter a Ghana phone number, like 024 123 4567.');
  return digits;
}

// ── Pop-up boxes ── Uses the browser's own dialog, so Esc and keyboard focus work.
export function popup(content) {
  const box = document.createElement('dialog');
  box.innerHTML = html`<button type="button" class="close" aria-label="Close">×</button>${content}`;
  document.body.append(box);
  $('.close', box).onclick = () => box.close();
  box.addEventListener('close', () => box.remove());
  box.showModal();
  return box;
}
export const confirmBox = (question, yes) => new Promise((resolve) => {
  const box = popup(html`<h2>${question}</h2><div class="row"><button class="btn" data-yes>${yes}</button><button class="btn light" data-no>Cancel</button></div>`);
  $('[data-yes]', box).onclick = () => { resolve(true); box.close(); };
  $('[data-no]', box).onclick = () => box.close();
  box.addEventListener('close', () => resolve(false));
});
export function reportBox({ item, user, name }) {
  const box = popup(html`<h2>Report ${name}</h2><form class="form">
    <label>What is wrong?<select name="reason" required><option value="">Choose a reason</option>
      ${options(['Banned item', 'Fake or counterfeit', 'Possibly stolen', 'Scam or dishonest', 'Rude or threatening', 'Something else'])}</select></label>
    <label>Details (optional)<textarea name="details" maxlength="500" rows="3"></textarea></label>
    <button class="btn report">Send report</button></form>`);
  onSubmit($('form', box), async (v) => {
    await call('send_report', { p_reason: v.reason, p_details: v.details, p_item: item || null, p_user: user || null });
    box.close(); toast('Report sent. An admin will look at it.');
  });
}

// ── Photos ── Shrinks a photo on the phone before sending it. This also removes its hidden GPS location.
async function shrink(image, size) {
  const scale = Math.min(1, size / Math.max(image.width, image.height));
  const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(image.width * scale), height: Math.round(image.height * scale) });
  const pen = canvas.getContext('2d');
  pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((done) => { canvas.toBlob(done, 'image/jpeg', 0.75); });
}
// Saves two sizes: a large one for the item page and a small one for cards. Returns the saved path.
export async function uploadPhoto(file) {
  let image;
  try { image = await createImageBitmap(file); } catch { throw new Error(`"${file.name}" cannot be opened as a photo. Please use a JPG or PNG.`); }
  const path = `${state.me.id}/${crypto.randomUUID()}.jpg`;
  const send = async (to, size) => ask(sb.storage.from('photos').upload(to, await shrink(image, size), { contentType: 'image/jpeg', cacheControl: '31536000' }));
  await Promise.all([send(path, 1200), send(path.replace('.jpg', '_t.jpg'), 480)]);
  return path;
}
// A failed clean-up only leaves an unused file behind, so it never blocks the user.
export const deletePhotos = (paths) => {
  const own = paths.filter((p) => p && !p.startsWith('http')).flatMap((p) => [p, p.replace('.jpg', '_t.jpg')]);
  if (own.length) sb.storage.from('photos').remove(own).catch(console.warn);
};

// ── Item cards ── used on the home page, search, seller and saved pages.
export const card = (i) => html`<article class="card">
  <a href="#/item/${i.id}">
    <div class="photo"><img src="${photoUrl(i.photo || i.photos[0], true)}" alt="" loading="lazy" decoding="async">${i.condition !== 'Not applicable' && html`<span class="chip">${i.condition}</span>`}</div>
    <h3>${i.name}</h3>
    <p class="price">${money(i.price)}</p>
    <p class="meta">${icon('pin')}${i.location}</p>
  </a>
  <button class="save" data-save="${i.id}" aria-pressed="${!!i.saved}" aria-label="Save ${i.name}">${icon('heart')}</button>
</article>`;
export const grid = (items) => html`<div class="grid">${items.map(card)}</div>`;

// One listener handles every heart button on the site.
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-save]');
  if (!button) return;
  const saved = button.getAttribute('aria-pressed') === 'true', item_id = button.dataset.save;
  button.setAttribute('aria-pressed', !saved);
  await busy(button, async () => {
    try { await ask(saved ? sb.from('saves').delete().eq('item_id', item_id).eq('user_id', state.me.id) : sb.from('saves').insert({ item_id })); }
    catch (e) { if (e.code !== '23505') { button.setAttribute('aria-pressed', saved); throw e; } } // 23505 = already saved
  });
});
