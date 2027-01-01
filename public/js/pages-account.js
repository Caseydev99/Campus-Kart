// Welcome, sign up, log in, forgot password, buy-or-sell question, seller setup and profile pages.
import { CATEGORIES } from './config.js';
import { sb, state, go, $, html, icon, toast, ask, call, onSubmit, busy, money, locationInput, cleanPhone, uploadPhoto, deletePhotos, avatar, card, empty, loading, popup, photoUrl } from './lib.js';
import { refreshMe } from './app.js';

export const SCHOOL_ONLY = 'Please use your school email (@central.edu.gh) to join.';
// Friendly early check. The real check is in the database (1-setup.sql, part 2).
const isSchoolEmail = (e) => /^[^@\s]+@central\.edu\.gh$/i.test(e);
const here = () => location.origin + location.pathname; // where links in emails bring people back to

const googleButton = html`<button type="button" class="btn light wide" data-google>Continue with Google</button>`;
const wireGoogle = (el) => { $('[data-google]', el).onclick = (e) => busy(e.target, () =>
  ask(sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here(), queryParams: { hd: 'central.edu.gh', prompt: 'select_account' } } }))); };
const passwordField = (label, auto) => html`<label>${label}<input name="password" type="password" required ${auto === 'new-password' && html`minlength="8"`} autocomplete="${auto}"></label>`;
const emailField = html`<label>School email<input name="email" type="email" required autocomplete="email" placeholder="you@central.edu.gh"></label>`;

export function welcome(el) {
  el.innerHTML = html`<section class="welcome">
    <div class="stage" aria-hidden="true">
      <div class="bubble left"><p>Hi, is the rice cooker still available?</p><p class="mine">Yes. Library steps at 2pm?</p></div>
      <div class="phone"><div class="logo">Campus<span>Kart</span></div><div class="fake-search">${icon('search')}Search for a phone, a book…</div>
        <div class="cats">${CATEGORIES.map((c) => html`<div><span>${icon(c)}</span>${c}</div>`)}</div></div>
      <div class="bubble right">${icon('shield')}<strong>Students only</strong><p>Everyone joins with a @central.edu.gh email.</p></div>
    </div>
    <div class="pitch"><h1>Buy and sell with students on your campus.</h1>
      <div><p>Find it on CampusKart, meet on campus, check it, then pay by cash or MoMo.</p>
        <div class="row"><a class="btn" href="#/signup">Sign Up</a><a class="btn light" href="#/login">Log In</a></div></div></div>
  </section>`;
}

export function signup(el) {
  el.innerHTML = html`<section class="narrow"><h1>Join CampusKart</h1>${googleButton}<p class="or">or use your email</p>
    <form class="form"><label>Your name<input name="name" required minlength="2" maxlength="50" autocomplete="name"></label>
      ${emailField}${passwordField('Password (8 characters or more)', 'new-password')}
      <button class="btn wide">Sign Up</button></form>
    <p>By joining you agree to the <a href="#/rules">rules</a>. Already have an account? <a href="#/login">Log In</a></p></section>`;
  wireGoogle(el);
  onSubmit($('form', el), async (v) => {
    if (!isSchoolEmail(v.email)) throw new Error(SCHOOL_ONLY);
    await ask(sb.auth.signUp({ email: v.email, password: v.password, options: { data: { full_name: v.name }, emailRedirectTo: here() } }));
    checkEmail(el, v.email);
  });
}

function checkEmail(el, email) {
  el.innerHTML = html`<section class="narrow"><h1>Check your email</h1>
    <p>We sent a link to <strong>${email}</strong>. Open it to verify your email and finish joining.</p>
    <p>Nothing there? Look in spam. If you joined before, just <a href="#/login">log in</a>.</p>
    <button class="btn light">Send it again</button></section>`;
  $('button', el).onclick = (e) => busy(e.target, async () => {
    await ask(sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: here() } }));
    toast('Sent. Check your email.');
  });
}

export function login(el) {
  el.innerHTML = html`<section class="narrow"><h1>Log in</h1>${googleButton}<p class="or">or use your email</p>
    <form class="form">${emailField}${passwordField('Password', 'current-password')}<button class="btn wide">Log In</button></form>
    <p><a href="#/forgot">Forgot password?</a></p><p>New here? <a href="#/signup">Sign Up</a></p></section>`;
  wireGoogle(el);
  onSubmit($('form', el), async (v) => {
    const { error } = await sb.auth.signInWithPassword({ email: v.email, password: v.password });
    if (error?.code === 'email_not_confirmed') { checkEmail(el, v.email); return; }
    if (error) throw error;
    await refreshMe(); go('/');
  });
}

export function forgot(el) {
  el.innerHTML = html`<section class="narrow"><h1>Forgot your password?</h1><p>Enter your school email and we will send you a link to set a new one.</p>
    <form class="form">${emailField}<button class="btn wide">Send link</button></form></section>`;
  onSubmit($('form', el), async (v) => {
    await ask(sb.auth.resetPasswordForEmail(v.email, { redirectTo: here() }));
    el.innerHTML = html`<section class="narrow"><h1>Check your email</h1><p>If <strong>${v.email}</strong> has an account, a link is on its way. It works once.</p></section>`;
  });
}

export function reset(el) {
  el.innerHTML = html`<section class="narrow"><h1>Set a new password</h1><form class="form">${passwordField('New password (8 characters or more)', 'new-password')}<button class="btn wide">Save password</button></form></section>`;
  onSubmit($('form', el), async (v) => { await ask(sb.auth.updateUser({ password: v.password })); toast('Password changed.'); go('/'); });
}

export function suspended(el) {
  el.innerHTML = html`<section class="narrow"><h1>Your account is suspended</h1><p>An admin paused this account after a report. You cannot see items, post or send messages for now.</p><button class="btn light">Log out</button></section>`;
  $('button', el).onclick = logout;
}
const logout = async () => { await sb.auth.signOut({ scope: 'local' }); await refreshMe(); go('/welcome'); };

// ── First visit: buy or sell? ──
export function start(el) {
  el.innerHTML = html`<section class="narrow"><h1>Are you here to buy or sell?</h1>
    <div class="choice"><button data-buy><strong>Buy</strong>Go straight to the items</button><a href="#/setup"><strong>Sell</strong>Set up your shop, about a minute</a></div>
    <p>You can do both later with the same account.</p></section>`;
  $('[data-buy]', el).onclick = (e) => busy(e.currentTarget, async () => {
    await ask(sb.from('profiles').update({ onboarded: true }).eq('id', state.me.id)); await refreshMe(); go('/');
  });
}

// ── Seller setup, also used to edit the profile later ──
const photoField = (p) => html`<label class="avatar-pick">${avatar(p)}<span>${p.avatar ? 'Change photo' : 'Add a profile photo'}</span><input type="file" name="photo" accept="image/*"></label>`;
const sellerFields = (p) => html`
  <label>Phone / WhatsApp number<input name="phone" type="tel" required value="${p.phone ? '0' + p.phone.slice(3) : ''}" placeholder="024 123 4567" autocomplete="tel"><small>Only logged-in students can see it.</small></label>
  <label>Campus location or hostel${locationInput(p.location || '')}</label>
  <label>What do you sell?<input name="sells" required minlength="2" maxlength="120" value="${p.sells || ''}" placeholder="Phone accessories, used books"></label>`;
function wirePhoto(el) {
  $('[name=photo]', el).onchange = (e) => {
    const file = e.target.files[0]; if (!file) return;
    $('.avatar', el).outerHTML = html`<img class="avatar" src="${URL.createObjectURL(file)}" alt="">`;
  };
}
async function saveProfile(v, seller) {
  const change = { display_name: v.display_name, onboarded: true };
  if (seller) Object.assign(change, { is_seller: true, phone: cleanPhone(v.phone), location: v.location, sells: v.sells });
  const old = state.me.avatar;
  if (v.photo?.size) change.avatar = await uploadPhoto(v.photo);
  else if (seller && !old) throw new Error('Please add a profile photo so buyers know who to look for.');
  await ask(sb.from('profiles').update(change).eq('id', state.me.id));
  if (change.avatar) deletePhotos([old]);
  await refreshMe();
}

export function setup(el) {
  const p = state.me;
  el.innerHTML = html`<section class="narrow"><h1>Set up your shop</h1><form class="form">
    ${photoField(p)}<label>Shop or display name<input name="display_name" required minlength="2" maxlength="50" value="${p.display_name === 'Student' ? '' : p.display_name}"></label>
    ${sellerFields(p)}<button class="btn wide">Finish and start selling</button></form></section>`;
  wirePhoto(el);
  onSubmit($('form', el), async (v) => { await saveProfile(v, true); toast('Your shop is ready.'); go('/sell'); });
}

export async function profile(el) {
  const p = state.me;
  el.innerHTML = html`<section><div class="who">${avatar(p)}<div><h1>${p.display_name}</h1><p>${state.email}</p></div></div>
    <div class="row">
      ${p.is_seller ? html`<a class="btn" href="#/sell">Seller dashboard</a>` : html`<a class="btn" href="#/setup">Become a seller</a>`}
      ${p.is_admin && html`<a class="btn light" href="#/admin/reports">Admin page</a>`}
      <button class="btn light" data-edit>Edit profile</button><button class="btn light" data-out>Log out</button></div></section>
    <section><h2>Saved items</h2><div data-saved>${loading()}</div></section>
    <section><h2>Things you bought</h2><div data-bought>${loading('lines')}</div></section>
    <section data-blocked hidden></section>`;
  $('[data-out]', el).onclick = logout;
  $('[data-edit]', el).onclick = () => {
    const box = popup(html`<h2>Edit profile</h2><form class="form">${photoField(p)}
      <label>Name<input name="display_name" required minlength="2" maxlength="50" value="${p.display_name}"></label>${p.is_seller && sellerFields(p)}
      <p><small>Your account email is ${state.email} and cannot be changed.</small></p><button class="btn">Save</button></form>`);
    wirePhoto(box);
    onSubmit($('form', box), async (v) => { await saveProfile(v, p.is_seller); box.close(); toast('Profile saved.'); profile(el); });
  };

  const [saves, bought, reviews, blocks] = await Promise.all([
    ask(sb.from('saves').select('*').eq('user_id', p.id).order('created_at', { ascending: false }).limit(100)),
    ask(sb.from('items').select('*').eq('buyer_id', p.id).order('sold_at', { ascending: false })),
    ask(sb.from('reviews').select('*').eq('buyer_id', p.id)),
    ask(sb.from('blocks').select('*').eq('blocker_id', p.id)),
  ]);
  const ids = saves.map((s) => s.item_id);
  const items = ids.length ? (await ask(sb.from('items').select('*').in('id', ids).eq('status', 'available'))).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)) : [];
  $('[data-saved]', el).innerHTML = items.length ? html`<div class="grid">${items.map((i) => card({ ...i, saved: true }))}</div>`
    : empty('Nothing saved yet', 'Tap the heart on an item to keep it here.');

  const reviewed = new Set(reviews.map((r) => r.item_id));
  $('[data-bought]', el).innerHTML = bought.length ? html`<ul class="list">${bought.map((i) => html`<li><img src="${photoUrl(i.photos[0], true)}" alt="" loading="lazy">
      <div><strong>${i.name}</strong><p>${money(i.price)}</p></div>${reviewed.has(i.id) ? html`<span>Reviewed</span>` : html`<button class="btn" data-review="${i.id}">Leave a review</button>`}</li>`)}</ul>`
    : empty('No purchases yet', 'When a seller marks an item as sold to you, you can review them here.');
  el.querySelectorAll('[data-review]').forEach((b) => { b.onclick = () => reviewBox(b.dataset.review, () => profile(el)); });

  if (blocks.length) {
    const people = await ask(sb.from('profiles').select('*').in('id', blocks.map((b) => b.blocked_id)));
    const box = $('[data-blocked]', el);
    box.hidden = false;
    box.innerHTML = html`<h2>People you blocked</h2><ul class="list">${blocks.map((b) => html`<li><div><strong>${people.find((x) => x.id === b.blocked_id)?.display_name || 'Student'}</strong></div><button class="btn light" data-unblock="${b.blocked_id}">Unblock</button></li>`)}</ul>`;
    box.querySelectorAll('[data-unblock]').forEach((b) => { b.onclick = () => busy(b, async () => {
      await ask(sb.from('blocks').delete().eq('blocked_id', b.dataset.unblock).eq('blocker_id', p.id)); toast('Unblocked.'); profile(el);
    }); });
  }
}

export function reviewBox(itemId, done) {
  const box = popup(html`<h2>How was the seller?</h2><form class="form">
    <fieldset class="rate"><legend>Star rating</legend>${[5, 4, 3, 2, 1].map((n) => html`<input type="radio" name="rating" id="r${n}" value="${n}" required><label for="r${n}"><span class="sr">${n} star${n > 1 && 's'}</span>★</label>`)}</fieldset>
    <label>Short review (optional)<textarea name="body" maxlength="300" rows="3"></textarea></label><button class="btn">Post review</button></form>`);
  onSubmit($('form', box), async (v) => {
    await call('leave_review', { p_item: itemId, p_rating: Number(v.rating), p_body: v.body }); box.close(); toast('Thanks. Your review is posted.'); done();
  });
}

export function rules(el) {
  el.innerHTML = html`<section class="narrow"><h1>Rules and safety</h1>
    <h2>Never post</h2><p>Weapons, drugs, alcohol, stolen items, fake goods or exam materials. Posts like these are removed and the account can be suspended.</p>
    <h2>Meeting up</h2><p>Meet in a public place on campus and check the item before you pay. Pay the seller directly by cash or MoMo. CampusKart never handles money and will never ask for your MoMo PIN.</p>
    <h2>If something is wrong</h2><p>Use Report on any item, seller or chat. You can also block someone so they cannot message you or see your number.</p></section>`;
}
