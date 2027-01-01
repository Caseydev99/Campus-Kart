-- CampusKart database. Run this whole file ONCE in Supabase > SQL Editor.
-- Every safety rule lives here, so nobody can get round it by editing the website.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;  -- finds words with small spelling mistakes

-- ───────────────────────── 1. TABLES ─────────────────────────

create table public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  display_name text not null default 'Student' check (char_length(trim(display_name)) between 2 and 50),
  avatar       text check (avatar like id::text || '/%'),
  phone        text check (phone ~ '^233[0-9]{9}$'),
  location     text check (char_length(location) between 2 and 60),
  sells        text check (char_length(sells) between 2 and 120),
  is_seller    boolean not null default false,
  onboarded    boolean not null default false,
  is_admin     boolean not null default false,
  suspended    boolean not null default false,
  created_at   timestamptz not null default now(),
  constraint seller_details check (not is_seller or (phone is not null and location is not null and sells is not null))
);

create table public.items (
  id          uuid primary key default gen_random_uuid(),
  seller_id   uuid not null default auth.uid() references public.profiles on delete cascade,
  name        text not null check (char_length(trim(name)) between 3 and 80),
  category    text not null check (category in ('Phones & Laptops','Books','Fashion','Hostel Items','Food','Beauty','Services','Other')),
  price       numeric(10,2) not null check (price between 0 and 1000000),
  condition   text not null check (condition in ('New','Like new','Good','Fair','Not applicable')),
  description text not null check (char_length(trim(description)) between 10 and 1500),
  location    text not null check (char_length(trim(location)) between 2 and 60),
  photos      text[] not null check (cardinality(photos) between 1 and 5),
  status      text not null default 'available' check (status in ('available','sold')),
  buyer_id    uuid references public.profiles on delete set null,
  sold_at     timestamptz,
  created_at  timestamptz not null default now()
);
create index on public.items (status, created_at desc);
create index on public.items (seller_id);

create table public.saves (
  user_id uuid not null default auth.uid() references public.profiles on delete cascade,
  item_id uuid not null references public.items on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index on public.saves (item_id);

-- One row per person per item, so refreshing the page does not inflate the count.
create table public.item_views (
  item_id uuid references public.items on delete cascade,
  user_id uuid references public.profiles on delete cascade,
  primary key (item_id, user_id)
);

create table public.wanted (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references public.profiles on delete cascade,
  title      text not null check (char_length(trim(title)) between 3 and 80),
  details    text not null default '' check (char_length(details) <= 500),
  budget     numeric(10,2) check (budget between 0 and 1000000),
  category   text not null check (category in ('Phones & Laptops','Books','Fashion','Hostel Items','Food','Beauty','Services','Other')),
  created_at timestamptz not null default now()
);
create index on public.wanted (created_at desc);

-- A chat is about one item OR one Wanted post. "title" is kept if that post is deleted later.
create table public.chats (
  id             uuid primary key default gen_random_uuid(),
  item_id        uuid references public.items on delete set null,
  wanted_id      uuid references public.wanted on delete set null,
  title          text not null,
  seller_id      uuid not null references public.profiles on delete cascade,
  buyer_id       uuid not null references public.profiles on delete cascade,
  seller_read_at timestamptz not null default now(),
  buyer_read_at  timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  check (seller_id <> buyer_id),
  unique (item_id, buyer_id),
  unique (wanted_id, seller_id)
);
create index on public.chats (seller_id);
create index on public.chats (buyer_id);

create table public.messages (
  id         bigint generated always as identity primary key,
  chat_id    uuid not null references public.chats on delete cascade,
  sender_id  uuid not null default auth.uid() references public.profiles on delete cascade,
  body       text not null check (char_length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index on public.messages (chat_id, id);

-- Reviews stay when the item is deleted, so a seller cannot erase a bad one.
create table public.reviews (
  id         uuid primary key default gen_random_uuid(),
  item_id    uuid unique references public.items on delete set null,
  seller_id  uuid not null references public.profiles on delete cascade,
  buyer_id   uuid not null references public.profiles on delete cascade,
  rating     int not null check (rating between 1 and 5),
  body       text not null default '' check (char_length(body) <= 300),
  created_at timestamptz not null default now()
);
create index on public.reviews (seller_id);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles on delete set null,
  user_id     uuid references public.profiles on delete cascade,  -- the person reported
  item_id     uuid references public.items on delete set null,
  item_name   text,
  reason      text not null check (char_length(reason) between 3 and 60),
  details     text not null default '' check (char_length(details) <= 500),
  resolved    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table public.blocks (
  blocker_id uuid not null default auth.uid() references public.profiles on delete cascade,
  blocked_id uuid not null references public.profiles on delete cascade,
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);

-- ───────────────────────── 2. SCHOOL EMAIL RULE ─────────────────────────

create function public.is_school_email(address text) returns boolean
language sql immutable set search_path = ''
as $$ select coalesce(lower(address) ~ '^[^@[:space:]]+@central\.edu\.gh$', false) $$;

-- Supabase calls this before creating ANY account (password or Google) and shows our message.
-- Turn it on in Authentication > Hooks > "Before User Created".
create function public.before_user_created(event jsonb) returns jsonb
language plpgsql set search_path = ''
as $$
begin
  if public.is_school_email(event->'user'->>'email') then return '{}'::jsonb; end if;
  return jsonb_build_object('error', jsonb_build_object(
    'http_code', 400, 'message', 'Please use your school email (@central.edu.gh) to join.'));
end $$;
grant usage on schema public to supabase_auth_admin;
grant execute on function public.before_user_created to supabase_auth_admin;

-- The lock behind the hook: even with the hook off, no other email can be saved or changed to.
create function public.enforce_school_email() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_school_email(new.email)
     or (coalesce(new.email_change, '') <> '' and not public.is_school_email(new.email_change)) then
    raise exception 'Please use your school email (@central.edu.gh) to join.';
  end if;
  return new;
end $$;
create trigger enforce_school_email before insert or update of email, email_change on auth.users
  for each row execute function public.enforce_school_email();

-- Each new account gets a profile automatically.
create function public.create_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare n text := left(trim(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '')), 50);
begin
  insert into public.profiles (id, display_name) values (new.id, case when char_length(n) >= 2 then n else 'Student' end);
  return new;
end $$;
create trigger create_profile after insert on auth.users for each row execute function public.create_profile();

-- ───────────────────────── 3. "WHO IS ASKING?" HELPERS ─────────────────────────

-- True when the person is logged in, has verified their email and is not suspended.
create function public.can_use() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from auth.users u join public.profiles p on p.id = u.id
       where u.id = auth.uid() and u.email_confirmed_at is not null and not p.suspended) $$;

create function public.can_sell() returns boolean
language sql stable security definer set search_path = ''
as $$ select public.can_use() and exists (select 1 from public.profiles where id = auth.uid() and is_seller) $$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$ select public.can_use() and exists (select 1 from public.profiles where id = auth.uid() and is_admin) $$;

-- True when I blocked them or they blocked me.
create function public.is_blocked(other uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.blocks
       where (blocker_id = auth.uid() and blocked_id = other) or (blocker_id = other and blocked_id = auth.uid())) $$;

create function public.blocked_me(other uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.blocks where blocker_id = other and blocked_id = auth.uid()) $$;

-- Posts by blocked or suspended people are hidden.
create function public.poster_ok(poster uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select not public.is_blocked(poster) and exists (select 1 from public.profiles where id = poster and not suspended) $$;

-- ───────────────────────── 4. CONTENT CHECKS ─────────────────────────

-- shortcut: a word list only catches obvious posts, rely on Report + admin for the rest; add words here as you learn.
create function public.is_banned(txt text) returns boolean
language sql immutable set search_path = ''
as $$ select lower(txt) ~ ('\y(pistols?|rifles?|handguns?|firearms?|ammunition|tasers?|pepper spray|'
  || 'weed|marijuana|cannabis|cocaine|heroin|tramadol|codeine|'
  || 'beers?|vodka|whisk(e)?y|akpeteshie|schnapps|alcoholic|'
  || 'stolen|counterfeit|replicas?|first copy|'
  || 'apor|leaked|exam (papers?|questions?|answers?)|past questions?)\y') $$;

create function public.check_item() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if public.is_banned(new.name || ' ' || new.description) then
    raise exception 'This looks like a banned item. Weapons, drugs, alcohol, stolen items, fake goods and exam materials are not allowed.';
  end if;
  -- Photos must be the seller's own uploads (auth.uid() is empty only in the SQL Editor, for sample data).
  if auth.uid() is not null and exists (select 1 from unnest(new.photos) p where p is null or p not like new.seller_id::text || '/%') then
    raise exception 'Please upload your own photos.';
  end if;
  return new;
end $$;
create trigger check_item before insert or update of name, description, photos on public.items
  for each row execute function public.check_item();

create function public.check_wanted() returns trigger
language plpgsql set search_path = ''
as $$
begin
  if public.is_banned(new.title || ' ' || new.details) then
    raise exception 'This looks like a banned item. Weapons, drugs, alcohol, stolen items, fake goods and exam materials are not allowed.';
  end if;
  return new;
end $$;
create trigger check_wanted before insert or update on public.wanted for each row execute function public.check_wanted();

-- ───────────────────────── 5. ROW SECURITY: who can see and change what ─────────────────────────

alter table public.profiles   enable row level security;
alter table public.items      enable row level security;
alter table public.saves      enable row level security;
alter table public.item_views enable row level security;
alter table public.wanted     enable row level security;
alter table public.chats      enable row level security;
alter table public.messages   enable row level security;
alter table public.reviews    enable row level security;
alter table public.reports    enable row level security;
alter table public.blocks     enable row level security;

-- Start from "nothing is allowed", then open only what the website needs.
revoke all on public.profiles, public.items, public.saves, public.item_views, public.wanted,
  public.chats, public.messages, public.reviews, public.reports, public.blocks from anon, authenticated;

grant select on public.profiles, public.items, public.saves, public.wanted, public.chats,
  public.messages, public.reviews, public.reports, public.blocks to authenticated;
-- Column lists matter: is_admin, suspended, status and buyer_id are missing, so users cannot set them.
grant update (display_name, avatar, phone, location, sells, is_seller, onboarded) on public.profiles to authenticated;
grant insert (name, category, price, condition, description, location, photos),
      update (name, category, price, condition, description, location, photos), delete on public.items to authenticated;
grant insert (item_id), delete on public.saves to authenticated;
grant insert (title, details, budget, category), delete on public.wanted to authenticated;
grant insert (chat_id, body) on public.messages to authenticated;
grant insert (blocked_id), delete on public.blocks to authenticated;
grant update (resolved) on public.reports to authenticated;

create policy "see profiles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or (select public.is_admin()) or ((select public.can_use()) and not public.blocked_me(id)));
create policy "edit own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid()) and (select public.can_use())) with check (id = (select auth.uid()));

create policy "see items" on public.items for select to authenticated
  using ((select public.can_use()) and (
    seller_id = (select auth.uid()) or buyer_id = (select auth.uid()) or (select public.is_admin())
    or (status = 'available' and public.poster_ok(seller_id))));
create policy "sellers post items" on public.items for insert to authenticated
  with check (seller_id = (select auth.uid()) and (select public.can_sell()));
create policy "edit own unsold items" on public.items for update to authenticated
  using (seller_id = (select auth.uid()) and status = 'available' and (select public.can_use()))
  with check (seller_id = (select auth.uid()));
create policy "delete own items, admin any" on public.items for delete to authenticated
  using ((seller_id = (select auth.uid()) and (select public.can_use())) or (select public.is_admin()));

create policy "own saves" on public.saves for all to authenticated
  using (user_id = (select auth.uid()) and (select public.can_use()))
  with check (user_id = (select auth.uid()) and (select public.can_use()));

create policy "see wanted" on public.wanted for select to authenticated
  using ((select public.can_use()) and (user_id = (select auth.uid()) or (select public.is_admin()) or public.poster_ok(user_id)));
create policy "post wanted" on public.wanted for insert to authenticated
  with check (user_id = (select auth.uid()) and (select public.can_use()));
create policy "delete own wanted, admin any" on public.wanted for delete to authenticated
  using ((user_id = (select auth.uid()) and (select public.can_use())) or (select public.is_admin()));

-- Only the two people in a chat can read it. Admins cannot.
create policy "own chats" on public.chats for select to authenticated
  using ((select public.can_use()) and (select auth.uid()) in (seller_id, buyer_id));
create policy "read own messages" on public.messages for select to authenticated
  using ((select public.can_use()) and exists (select 1 from public.chats c
    where c.id = chat_id and (select auth.uid()) in (c.seller_id, c.buyer_id)));
create policy "send in own chats" on public.messages for insert to authenticated
  with check (sender_id = (select auth.uid()) and (select public.can_use()) and exists (select 1 from public.chats c
    where c.id = chat_id and (select auth.uid()) in (c.seller_id, c.buyer_id)
      and not public.is_blocked(case when c.seller_id = (select auth.uid()) then c.buyer_id else c.seller_id end)));

create policy "see reviews" on public.reviews for select to authenticated using ((select public.can_use()));
create policy "admin sees reports" on public.reports for select to authenticated using ((select public.is_admin()));
create policy "admin closes reports" on public.reports for update to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "own blocks" on public.blocks for all to authenticated
  using (blocker_id = (select auth.uid())) with check (blocker_id = (select auth.uid()) and (select public.can_use()));

-- ───────────────────────── 6. ACTIONS the website calls ─────────────────────────

-- Home page and search in one. Row security above still applies to what it returns.
-- "seed" makes the random order change on refresh but stay steady while scrolling.
create function public.search_items(
  q text default '', cat text default null, min_price numeric default null, max_price numeric default null,
  cond text default null, loc text default null, seller uuid default null, skip uuid default null,
  sort text default 'random', seed text default '', lim int default 24, off int default 0)
returns table (id uuid, name text, price numeric, condition text, location text, category text,
               photo text, created_at timestamptz, saved boolean)
language sql stable set search_path = public, extensions
as $$
  with words as (
    -- "known" words appear in some item as typed. Only unknown words get spelling help, so "speaker" does not find sneakers.
    select w, exists (select 1 from items i where i.status = 'available'
      and position(w in lower(i.name || ' ' || i.category || ' ' || i.description)) > 0) as known
    from regexp_split_to_table(lower(trim(left(coalesce(q, ''), 80))), '\s+') w where w <> ''
  ), found as (
    select i.*, lower(i.name || ' ' || i.category) as title, lower(i.description) as about from items i
    where i.status = 'available'
      and (cat is null or i.category = cat)
      and (min_price is null or i.price >= min_price)
      and (max_price is null or i.price <= max_price)
      and (cond is null or i.condition = cond)
      and (loc is null or position(lower(loc) in lower(i.location)) > 0)
      and (seller is null or i.seller_id = seller)
      and (skip is null or i.id <> skip)
  )
  select f.id, f.name, f.price, f.condition, f.location, f.category, f.photos[1], f.created_at,
         exists (select 1 from saves s where s.item_id = f.id and s.user_id = auth.uid())
  from found f
  where not exists (select 1 from words
    where position(w in title) = 0 and position(w in about) = 0 and (known or word_similarity(w, title) < 0.4))
  order by
    case when sort = 'best' then (select sum(case when position(w in title) > 0 then 2 else word_similarity(w, title) end) from words) end desc nulls last,
    case when sort = 'low' then f.price end asc,
    case when sort = 'high' then f.price end desc,
    case when sort = 'random' then md5(f.id::text || seed) end,
    f.created_at desc, f.id
  limit least(lim, 50) offset off
$$;

create function public.record_view(p_item uuid) returns void
language sql security definer set search_path = ''
as $$ insert into public.item_views select i.id, auth.uid() from public.items i
      where i.id = p_item and i.seller_id <> auth.uid() and public.can_use() on conflict do nothing $$;

create function public.my_items()
returns table (id uuid, name text, price numeric, status text, photos text[], created_at timestamptz, views bigint, saves bigint)
language sql stable security definer set search_path = ''
as $$ select i.id, i.name, i.price, i.status, i.photos, i.created_at,
        (select count(*) from public.item_views v where v.item_id = i.id),
        (select count(*) from public.saves s where s.item_id = i.id)
      from public.items i where i.seller_id = auth.uid() and public.can_use() order by i.status, i.created_at desc $$;

create function public.seller_rating(p_seller uuid) returns table (average numeric, total bigint)
language sql stable set search_path = ''
as $$ select round(avg(rating), 1), count(*) from public.reviews where seller_id = p_seller $$;

-- Opens (or re-opens) the chat about an item or a Wanted post and returns its id.
create function public.start_chat(p_item uuid default null, p_wanted uuid default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare me uuid := auth.uid(); i public.items; w public.wanted; result uuid;
begin
  if not public.can_use() then raise exception 'Please verify your email first.'; end if;
  if p_item is not null then
    select * into i from public.items where id = p_item and status = 'available';
    if i.id is null or not public.poster_ok(i.seller_id) then raise exception 'This item is no longer available.'; end if;
    if i.seller_id = me then raise exception 'This is your own item.'; end if;
    insert into public.chats (item_id, title, seller_id, buyer_id) values (i.id, i.name, i.seller_id, me) on conflict do nothing;
    select id into result from public.chats where item_id = i.id and buyer_id = me;
  else
    select * into w from public.wanted where id = p_wanted;
    if w.id is null or not public.poster_ok(w.user_id) then raise exception 'This request is no longer available.'; end if;
    if w.user_id = me then raise exception 'This is your own request.'; end if;
    insert into public.chats (wanted_id, title, seller_id, buyer_id) values (w.id, 'Wanted: ' || w.title, me, w.user_id) on conflict do nothing;
    select id into result from public.chats where wanted_id = w.id and seller_id = me;
  end if;
  return result;
end $$;

create function public.my_chats()
returns table (id uuid, item_id uuid, title text, photo text, item_status text, is_seller boolean, can_review boolean,
               other_id uuid, other_name text, other_avatar text, last_body text, last_at timestamptz, unread bigint)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.item_id, c.title, i.photos[1], i.status, c.seller_id = auth.uid(),
    i.buyer_id = auth.uid() and not exists (select 1 from public.reviews r where r.item_id = i.id),
    p.id, p.display_name, p.avatar, m.body, coalesce(m.created_at, c.created_at),
    (select count(*) from public.messages x where x.chat_id = c.id and x.sender_id <> auth.uid()
       and x.created_at > case when c.seller_id = auth.uid() then c.seller_read_at else c.buyer_read_at end)
  from public.chats c
  join public.profiles p on p.id = case when c.seller_id = auth.uid() then c.buyer_id else c.seller_id end
  left join public.items i on i.id = c.item_id
  left join lateral (select body, created_at from public.messages where chat_id = c.id order by id desc limit 1) m on true
  where auth.uid() in (c.seller_id, c.buyer_id) and public.can_use()
  order by 12 desc
$$;

create function public.unread_count() returns bigint
language sql stable security definer set search_path = ''
as $$ select count(*) from public.messages m join public.chats c on c.id = m.chat_id
      where auth.uid() in (c.seller_id, c.buyer_id) and m.sender_id <> auth.uid() and public.can_use()
        and m.created_at > case when c.seller_id = auth.uid() then c.seller_read_at else c.buyer_read_at end $$;

create function public.mark_read(p_chat uuid) returns void
language sql security definer set search_path = ''
as $$ update public.chats set
        seller_read_at = case when seller_id = auth.uid() then clock_timestamp() else seller_read_at end,
        buyer_read_at  = case when buyer_id  = auth.uid() then clock_timestamp() else buyer_read_at end
      where id = p_chat and auth.uid() in (seller_id, buyer_id) $$;

-- p_buyer is empty when the item went to someone who never messaged on CampusKart.
create function public.mark_sold(p_item uuid, p_buyer uuid default null) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.can_use() then raise exception 'You cannot do this.'; end if;
  if p_buyer is not null and not exists (select 1 from public.chats
      where item_id = p_item and seller_id = auth.uid() and buyer_id = p_buyer) then
    raise exception 'Pick a buyer who messaged you about this item.';
  end if;
  update public.items set status = 'sold', buyer_id = p_buyer, sold_at = now()
    where id = p_item and seller_id = auth.uid() and status = 'available';
  if not found then raise exception 'This item is not yours or is already sold.'; end if;
end $$;

create function public.leave_review(p_item uuid, p_rating int, p_body text default '') returns void
language plpgsql security definer set search_path = ''
as $$
declare i public.items;
begin
  select * into i from public.items where id = p_item and status = 'sold' and buyer_id = auth.uid();
  if i.id is null or not public.can_use() then raise exception 'Only the buyer of a sold item can review it.'; end if;
  if exists (select 1 from public.reviews where item_id = p_item) then raise exception 'You already reviewed this item.'; end if;
  insert into public.reviews (item_id, seller_id, buyer_id, rating, body)
    values (i.id, i.seller_id, auth.uid(), p_rating, trim(coalesce(p_body, '')));
end $$;

create function public.send_report(p_reason text, p_details text default '', p_item uuid default null, p_user uuid default null) returns void
language plpgsql security definer set search_path = ''
as $$
declare i public.items;
begin
  if not public.can_use() then raise exception 'Please log in first.'; end if;
  if p_item is not null then
    select * into i from public.items where id = p_item;
    p_user := i.seller_id;
  end if;
  if p_user is null or p_user = auth.uid() then raise exception 'This cannot be reported.'; end if;
  insert into public.reports (reporter_id, user_id, item_id, item_name, reason, details)
    values (auth.uid(), p_user, i.id, i.name, p_reason, trim(coalesce(p_details, '')));
end $$;

create function public.admin_users()
returns table (id uuid, email text, display_name text, is_seller boolean, is_admin boolean, suspended boolean, created_at timestamptz, items bigint)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  return query select p.id, u.email::text, p.display_name, p.is_seller, p.is_admin, p.suspended, p.created_at,
      (select count(*) from public.items i where i.seller_id = p.id)
    from public.profiles p join auth.users u on u.id = p.id order by p.created_at desc;
end $$;

create function public.set_suspended(p_user uuid, p_suspended boolean) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then raise exception 'Admins only.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot suspend yourself.'; end if;
  update public.profiles set suspended = p_suspended where id = p_user;
end $$;

-- Only logged-in users may call these; visitors may call nothing.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.can_use, public.can_sell, public.is_admin, public.is_blocked, public.blocked_me, public.poster_ok,
  public.is_banned, public.search_items, public.record_view, public.my_items, public.seller_rating, public.start_chat,
  public.my_chats, public.unread_count, public.mark_read, public.mark_sold, public.leave_review, public.send_report,
  public.admin_users, public.set_suspended to authenticated;
grant execute on function public.before_user_created, public.is_school_email to supabase_auth_admin;

-- ───────────────────────── 7. PHOTO STORAGE ─────────────────────────

-- Anyone with a photo's exact (random) link can open it; only owners can add or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('photos', 'photos', true, 2097152, array['image/jpeg']);

create policy "upload to own folder" on storage.objects for insert to authenticated
  with check (bucket_id = 'photos' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.can_use()));
create policy "see own files" on storage.objects for select to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
create policy "delete own files" on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or (select public.is_admin())));
