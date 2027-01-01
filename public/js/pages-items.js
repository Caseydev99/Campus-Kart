// Home, search, item page, seller page, seller dashboard and the post/edit form.
import { CATEGORIES, CONDITIONS, LOCATIONS } from './config.js';
import { sb, state, go, $, html, icon, money, ago, photoUrl, avatar, stars, SAFETY, empty, loading, toast, ask, call, onSubmit, busy, options, locationInput, confirmBox, popup, reportBox, uploadPhoto, deletePhotos, card, grid } from './lib.js';
import { noticeStrip } from './pages-talk.js';

// Loads more items each time the reader gets near the bottom of the page.
function endless(el, args, seen) {
  const end = document.createElement('div');
  el.after(end);
  let off = seen, working = false;
  const watcher = new IntersectionObserver(async ([entry]) => {
    if (!entry.isIntersecting || working) return;
    working = true;
    try {
      const more = await call('search_items', { ...args, lim: 24, off });
      off += more.length;
      $('.grid', el).insertAdjacentHTML('beforeend', more.map(card).join(''));
      if (more.length < 24) watcher.disconnect();
      else { watcher.unobserve(end); watcher.observe(end); } // check again, in case the page is still short
    } catch { toast('Could not load more items. Scroll again to retry.', 'error'); }
    working = false;
  }, { rootMargin: '600px' });
  watcher.observe(end);
}

// Section title in two tones, with a round arrow button that opens the full list.
const sectionHead = (title, more, link) => html`<div class="head"><h2>${title} <span>${more}</span></h2><a class="round" href="${link}" aria-label="See all: ${title}">${icon('next')}</a></div>`;

// ── Home ──
export async function home(el) {
  const seed = Math.random().toString(36); // a new mix on every refresh
  el.innerHTML = html`<section class="hero"><div><h1>Clear your room. Fill your pocket.</h1><p>Sell to students who live a short walk away.</p>
      <a class="btn sand" href="#/sell">Sell something</a></div><div class="floats" data-hero></div></section>
    <nav class="cats" aria-label="Categories">${CATEGORIES.map((c) => html`<a href="#/search?cat=${encodeURIComponent(c)}"><span>${icon(c)}</span>${c}</a>`)}</nav>
    <section>${sectionHead('On campus now.', 'A new mix every time you refresh.', '#/search')}<div data-first>${loading()}</div></section>
    <section data-wanted></section><section data-more><div class="grid"></div></section>`;
  const [items, wanted] = await Promise.all([call('search_items', { seed, lim: 15 }), ask(sb.from('wanted').select('*').order('created_at', { ascending: false }).limit(8))]);
  // 12 fill the grid evenly at every screen size; the last three float in the banner.
  const rest = items.slice(0, 12);
  $('[data-hero]', el).innerHTML = html`${items.slice(-3).map((i) => html`<a href="#/item/${i.id}"><img src="${photoUrl(i.photo, true)}" alt=""><span>${i.name}</span><b>${money(i.price)}</b></a>`)}`;
  $('[data-first]', el).innerHTML = items.length ? grid(rest)
    : empty('Nothing for sale yet', 'Be the first to put something up.', html`<a class="btn" href="#/sell">Sell something</a>`);
  $('[data-wanted]', el).innerHTML = html`${sectionHead('Wanted.', 'Students are looking for these.', '#/wanted')}${noticeStrip(wanted)}`;
  if (items.length === 15) endless($('[data-more]', el), { seed }, 15);
}

// ── Search ── The filters live in the web address, so Back and sharing a search both work.
export async function search(el, _, params) {
  const f = Object.fromEntries(params), q = f.q || '';
  const sort = f.sort || (q ? 'best' : 'new');
  const on = [f.cat, f.min, f.max, f.cond, f.loc].filter(Boolean).length;
  const pick = (name, value, text) => html`<option value="${value}" ${(name === 'sort' ? sort : f[name] || '') === value && html`selected`}>${text}</option>`;
  el.innerHTML = html`<div class="search-page">
    <form class="form filters"><details ${window.innerWidth >= 900 && html`open`}><summary>Filters${on > 0 && `, ${on} on`}</summary>
      <label>Category<select name="cat">${pick('cat', '', 'All categories')}${CATEGORIES.map((c) => pick('cat', c, c))}</select></label>
      <div class="pair"><label>Lowest GH₵<input name="min" type="number" min="0" inputmode="numeric" value="${f.min}"></label><label>Highest GH₵<input name="max" type="number" min="0" inputmode="numeric" value="${f.max}"></label></div>
      <label>Condition<select name="cond">${pick('cond', '', 'Any condition')}${CONDITIONS.slice(0, 4).map((c) => pick('cond', c, c))}</select></label>
      <label>Location<input name="loc" list="filter-places" maxlength="60" value="${f.loc}" placeholder="Any location"><datalist id="filter-places">${LOCATIONS.map((l) => html`<option value="${l}">`)}</datalist></label>
      <div class="row"><button class="btn">Show items</button><a class="btn light" href="#/search?q=${encodeURIComponent(q)}">Clear</a></div></details></form>
    <section><div class="head"><h1>${q ? html`Results for “${q}”` : f.cat || 'All items'}</h1>
      <label class="sort">Sort by <select>${q && pick('sort', 'best', 'Best match')}${pick('sort', 'new', 'Newest')}${pick('sort', 'low', 'Lowest price')}${pick('sort', 'high', 'Highest price')}</select></label></div>
      <div data-results>${loading()}</div></section></div>`;
  const open = (changes) => {
    const next = Object.entries({ ...f, ...changes }).filter(([, v]) => v);
    go('/search?' + new URLSearchParams(next));
  };
  $('.sort select', el).onchange = (e) => open({ sort: e.target.value });
  onSubmit($('form', el), async ({ cat, min, max, cond, loc }) => {
    if (min && max && Number(min) > Number(max)) throw new Error('The lowest price is higher than the highest price.');
    open({ cat, min, max, cond, loc });
  });

  const args = { q, cat: f.cat || null, min_price: f.min || null, max_price: f.max || null, cond: f.cond || null, loc: f.loc || null, sort };
  const items = await call('search_items', args);
  const box = $('[data-results]', el);
  if (items.length) {
    box.innerHTML = grid(items);
    if (items.length === 24) endless(box, args, 24);
    return;
  }
  // Nothing found: loosen the search step by step until there is something similar to show.
  let similar = [];
  for (const wider of [{ q }, f.cat && { cat: f.cat }, { sort: 'random', seed: String(Math.random()) }]) {
    if (!similar.length && wider) similar = await call('search_items', { ...wider, lim: 8 });
  }
  box.innerHTML = html`${empty('No items match', 'Ask for it instead. Sellers check the Wanted board.', html`<a class="btn" href="#/wanted/new?title=${encodeURIComponent(q)}">Post a Wanted request</a>`)}
    ${similar.length > 0 && html`<h2>You might like these</h2>${grid(similar)}`}`;
}

// Suggestions under the search box while typing.
export async function suggestions(text) {
  const t = text.toLowerCase();
  const cats = CATEGORIES.filter((c) => c.toLowerCase().includes(t));
  const items = await call('search_items', { q: text, sort: 'best', lim: 6 });
  for (const i of items) if (cats.length < 2 && !cats.includes(i.category)) cats.push(i.category);
  return html`${items.map((i) => html`<a href="#/item/${i.id}"><span>${i.name}</span><b>${money(i.price)}</b></a>`)}
    ${cats.map((c) => html`<a href="#/search?cat=${encodeURIComponent(c)}"><span>All in ${c}</span></a>`)}`;
}

// ── Item page ──
const gone = () => empty('This item is no longer available', 'It may have been sold or taken down.', html`<a class="btn" href="#/">See other items</a>`);
export async function item(el, id) {
  el.innerHTML = loading('lines');
  const i = await ask(sb.from('items').select('*').eq('id', id).maybeSingle());
  if (!i) { el.innerHTML = gone(); return; }
  const mine = i.seller_id === state.me.id;
  const [seller, [rating], saved, similar] = await Promise.all([
    ask(sb.from('profiles').select('*').eq('id', i.seller_id).maybeSingle()),
    call('seller_rating', { p_seller: i.seller_id }),
    ask(sb.from('saves').select('*').eq('item_id', id).eq('user_id', state.me.id)),
    call('search_items', { cat: i.category, skip: id, seed: id, lim: 8 }),
  ]);
  if (!seller) { el.innerHTML = gone(); return; }
  if (!mine) call('record_view', { p_item: id }).catch(console.warn);
  const hello = encodeURIComponent(`Hi, I saw your "${i.name}" on CampusKart. Is it still available?`);
  el.innerHTML = html`<article class="item">
    <div class="gallery"><div class="slides" tabindex="0" aria-label="Photos of ${i.name}">${i.photos.map((p, n) => html`<img src="${photoUrl(p)}" alt="${i.name}, photo ${n + 1} of ${i.photos.length}" ${n && html`loading="lazy"`}>`)}</div>
      ${i.photos.length > 1 && html`<button class="prev" aria-label="Previous photo">${icon('back')}</button><button class="next" aria-label="Next photo">${icon('next')}</button><span class="count">1 / ${i.photos.length}</span>`}</div>
    <div class="facts">
      <p class="price">${money(i.price)}</p><h1>${i.name}</h1>
      <dl>${i.condition !== 'Not applicable' && html`<div><dt>Condition</dt><dd>${i.condition}</dd></div>`}<div><dt>Location</dt><dd>${i.location}</dd></div><div><dt>Posted</dt><dd>${ago(i.created_at)}</dd></div></dl>
      ${i.status === 'sold' ? html`<p class="sold">Sold</p>` : mine ? html`<div class="row"><a class="btn" href="#/edit/${i.id}">Edit item</a><a class="btn light" href="#/sell">Seller dashboard</a></div>`
        : html`<div class="actions"><button class="btn" data-chat>Message Seller</button>
          ${seller.phone && html`<a class="btn light" href="https://wa.me/${seller.phone}?text=${hello}" target="_blank" rel="noopener">WhatsApp Seller</a>`}
          <button class="btn light heart" data-save="${i.id}" aria-pressed="${saved.length > 0}">${icon('heart')}Save</button></div>`}
      ${!mine && SAFETY}
      <h2>Description</h2><p class="text">${i.description}</p>
      <a class="who seller" href="#/seller/${seller.id}">${avatar(seller)}<div><strong>${seller.display_name}</strong>
        <p>${rating.total > 0 ? html`${stars(rating.average)} ${rating.average} (${rating.total})` : 'No reviews yet'}</p><p class="link">See all their items</p></div></a>
      ${!mine && html`<button class="btn report" data-report>Report</button>`}
      ${state.me.is_admin && !mine && html`<button class="btn" data-remove>Remove item (admin)</button>`}
    </div></article>
    ${similar.length > 0 && html`<section><h2>Similar items</h2>${grid(similar)}</section>`}`;

  const slides = $('.slides', el), count = $('.count', el);
  if (count) {
    const move = (n) => slides.scrollBy({ left: n * slides.clientWidth, behavior: 'smooth' });
    $('.prev', el).onclick = () => move(-1); $('.next', el).onclick = () => move(1);
    slides.onscroll = () => { count.textContent = `${Math.round(slides.scrollLeft / slides.clientWidth) + 1} / ${i.photos.length}`; };
  }
  const on = (selector, work) => { const b = $(selector, el); if (b) b.onclick = () => busy(b, work); };
  on('[data-chat]', async () => go('/chat/' + await call('start_chat', { p_item: id })));
  on('[data-report]', async () => reportBox({ item: id, name: i.name }));
  on('[data-remove]', async () => { if (await removeItem(i)) go('/'); });
}

export async function removeItem(i) {
  if (!await confirmBox(`Delete “${i.name}”? This cannot be undone.`, 'Delete')) return false;
  await ask(sb.from('items').delete().eq('id', i.id));
  deletePhotos(i.photos); toast('Item deleted.');
  return true;
}

// ── Seller's public page ──
export async function seller(el, id) {
  el.innerHTML = loading();
  const [p, [rating], items, reviews] = await Promise.all([
    ask(sb.from('profiles').select('*').eq('id', id).maybeSingle()), call('seller_rating', { p_seller: id }),
    call('search_items', { seller: id, sort: 'new', lim: 24 }),
    ask(sb.from('reviews').select('*').eq('seller_id', id).order('created_at', { ascending: false }).limit(20)),
  ]);
  if (!p) { el.innerHTML = empty('This student is not available', 'The account may be closed.', html`<a class="btn" href="#/">Go home</a>`); return; }
  const mine = id === state.me.id;
  el.innerHTML = html`<section><div class="who">${avatar(p)}<div><h1>${p.display_name}</h1>
      <p>${rating.total > 0 ? html`${stars(rating.average)} ${rating.average} from ${rating.total} review${rating.total > 1 && 's'}` : 'No reviews yet'}</p>
      ${p.is_seller && html`<p>${p.sells}. ${p.location}.</p>`}</div></div>
      ${!mine && html`<div class="row"><button class="btn report" data-report>Report</button><button class="btn light" data-block>Block</button></div>`}</section>
    <section><h2>Items for sale</h2><div data-items>${items.length ? grid(items) : empty('Nothing for sale', 'This student has no items up right now.')}</div></section>
    ${reviews.length > 0 && html`<section><h2>Reviews</h2><ul class="list reviews">${reviews.map((r) => html`<li><div>${stars(r.rating)}<p>${r.body || 'No comment left.'}</p><small>${ago(r.created_at)}</small></div></li>`)}</ul></section>`}`;
  if (items.length === 24) endless($('[data-items]', el), { seller: id, sort: 'new' }, 24);
  if (mine) return;
  $('[data-report]', el).onclick = () => reportBox({ user: id, name: p.display_name });
  $('[data-block]', el).onclick = () => block(id, p.display_name);
}
export async function block(id, name) {
  if (!await confirmBox(`Block ${name}? You will not see each other's posts or be able to message.`, 'Block')) return;
  try { await ask(sb.from('blocks').insert({ blocked_id: id })); } catch (e) { if (e.code !== '23505') { toast('Could not block. Please try again.', 'error'); return; } }
  toast('Blocked. You can undo this in your profile.'); go('/');
}

// ── Seller dashboard ──
export async function dashboard(el) {
  if (!state.me.is_seller) { go('/setup'); return; }
  el.innerHTML = html`<section><div class="head"><h1>Your shop</h1><a class="btn" href="#/post">Post an item</a></div><div data-list>${loading('lines')}</div></section>`;
  const items = await call('my_items');
  const box = $('[data-list]', el);
  if (!items.length) { box.innerHTML = empty('No items yet', 'Take a few clear photos in daylight and post your first item.'); return; }
  const sum = (k) => items.reduce((n, i) => n + Number(i[k]), 0);
  box.innerHTML = html`<p class="totals"><span><b>${items.filter((i) => i.status === 'available').length}</b> for sale</span><span><b>${sum('views')}</b> views</span><span><b>${sum('saves')}</b> saves</span></p>
    <ul class="list">${items.map((i) => html`<li data-id="${i.id}"><img src="${photoUrl(i.photos[0], true)}" alt="" loading="lazy">
      <div><strong>${i.status === 'sold' ? i.name : html`<a href="#/item/${i.id}">${i.name}</a>`}</strong><p>${money(i.price)}${i.status === 'sold' && html` <span class="sold">Sold</span>`}</p><small>${i.views} view${i.views != 1 && 's'}, ${i.saves} save${i.saves != 1 && 's'}, posted ${ago(i.created_at)}</small></div>
      <div class="row">${i.status === 'available' && html`<button class="btn" data-sold>Mark as sold</button><a class="btn light" href="#/edit/${i.id}">Edit</a>`}<button class="btn light" data-delete>Delete</button></div></li>`)}</ul>`;
  for (const li of box.querySelectorAll('li')) {
    const i = items.find((x) => x.id === li.dataset.id);
    const sold = $('[data-sold]', li), del = $('[data-delete]', li);
    if (sold) sold.onclick = () => busy(sold, () => soldBox(i, () => dashboard(el)));
    del.onclick = () => busy(del, async () => { if (await removeItem(i)) dashboard(el); });
  }
}

// Seller picks who bought it, from the people who messaged about this item.
export async function soldBox(i, done) {
  const buyers = (await call('my_chats')).filter((c) => c.is_seller && c.item_id === i.id);
  const box = popup(html`<h2>Who bought “${i.name}”?</h2><form class="form"><fieldset class="pick"><legend class="sr">Buyer</legend>
    ${buyers.map((b) => html`<label><input type="radio" name="buyer" value="${b.other_id}" required>${avatar({ avatar: b.other_avatar, display_name: b.other_name })}${b.other_name}</label>`)}
    <label><input type="radio" name="buyer" value="none" required>Someone who did not message me here</label></fieldset>
    <p><small>The buyer you pick can leave you a review. This cannot be changed later.</small></p><button class="btn">Mark as sold</button></form>`);
  onSubmit($('form', box), async (v) => {
    await call('mark_sold', { p_item: i.id, p_buyer: v.buyer === 'none' ? null : v.buyer }); box.close(); toast('Marked as sold.'); done();
  });
}

// ── Post or edit an item ──
export async function itemForm(el, id) {
  if (!state.me.is_seller) { go('/setup'); return; }
  let i = { location: state.me.location, photos: [] };
  if (id) {
    i = await ask(sb.from('items').select('*').eq('id', id).eq('seller_id', state.me.id).eq('status', 'available').maybeSingle());
    if (!i) { el.innerHTML = gone(); return; }
  }
  const photos = i.photos.map((path) => ({ path, url: photoUrl(path, true) })); // new photos are added as { file, url }
  el.innerHTML = html`<section class="narrow"><h1>${id ? 'Edit item' : 'Post an item'}</h1><form class="form">
    <fieldset class="photos"><legend>Photos (1 to 5)</legend><div data-photos></div></fieldset>
    <label>Item name<input name="name" required minlength="3" maxlength="80" value="${i.name}" placeholder="Rice cooker, 1.8 litres"></label>
    <div class="pair"><label>Category<select name="category" required><option value="">Choose</option>${options(CATEGORIES, i.category)}</select></label>
      <label>Condition<select name="condition" required><option value="">Choose</option>${options(CONDITIONS, i.condition)}</select></label></div>
    <label>Price in GH₵<input name="price" type="number" required min="0" max="1000000" step="0.01" inputmode="decimal" value="${i.price}"></label>
    <label>Description<textarea name="description" required minlength="10" maxlength="1500" rows="5" placeholder="Age, faults, what is included">${i.description}</textarea></label>
    <label>Where to collect it${locationInput(i.location)}</label>
    <p class="safety">Not allowed: weapons, drugs, alcohol, stolen items, fake goods and exam materials.</p>
    <button class="btn wide">${id ? 'Save changes' : 'Post item'}</button></form></section>`;
  const box = $('[data-photos]', el);
  const draw = () => {
    box.innerHTML = html`${photos.map((p, n) => html`<div class="thumb"><img src="${p.url}" alt="Photo ${n + 1}"><button type="button" data-n="${n}" aria-label="Remove photo ${n + 1}">×</button></div>`)}
      ${photos.length < 5 && html`<label class="add"><span>Add photo</span><input type="file" accept="image/*" multiple aria-label="Add photos"></label>`}`;
    box.querySelectorAll('button').forEach((b) => { b.onclick = () => { photos.splice(b.dataset.n, 1); draw(); }; });
    const input = $('input', box);
    if (input) input.onchange = () => {
      const files = [...input.files];
      if (photos.length + files.length > 5) toast('Only the first 5 photos were added.', 'error');
      photos.push(...files.slice(0, 5 - photos.length).map((file) => ({ file, url: URL.createObjectURL(file) })));
      draw();
    };
  };
  draw();
  onSubmit($('form', el), async (v) => {
    if (!photos.length) throw new Error('Add at least one photo.');
    // Uploaded photos keep their path, so pressing the button again after an error does not upload twice.
    await Promise.all(photos.map(async (p) => { p.path ??= await uploadPhoto(p.file); }));
    const row = { name: v.name, category: v.category, condition: v.condition, price: Number(v.price), description: v.description, location: v.location, photos: photos.map((p) => p.path) };
    if (id) {
      await ask(sb.from('items').update(row).eq('id', id));
      deletePhotos(i.photos.filter((p) => !row.photos.includes(p)));
    } else await ask(sb.from('items').insert(row));
    toast(id ? 'Changes saved.' : 'Your item is up.'); go('/sell');
  });
}
