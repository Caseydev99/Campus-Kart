-- OPTIONAL test items. Run after 1-setup.sql. Remove them any time with 3-delete-sample-data.sql.
-- Photos are public-domain (CC0) pictures linked from Flickr, Wikimedia Commons, StockSnap and rawpixel.
-- These accounts have no password, so nobody can log in as them. The phone numbers are made up.

insert into auth.users (id, instance_id, aud, role, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
  confirmation_token, recovery_token, email_change, email_change_token_new, created_at, updated_at)
select id::uuid, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', email, now(), '{}',
  jsonb_build_object('full_name', name), '', '', '', '', now(), now()
from (values
  ('5a000000-0000-4000-8000-000000000001', 'sample-seller-1@central.edu.gh', 'Sample: Room 14 Deals'),
  ('5a000000-0000-4000-8000-000000000002', 'sample-seller-2@central.edu.gh', 'Sample: Level 400 Clearout'),
  ('5a000000-0000-4000-8000-000000000003', 'sample-seller-3@central.edu.gh', 'Sample: Campus Plug')
) as s (id, email, name);

update public.profiles set is_seller = true, onboarded = true, phone = '233200000000', location = 'Miotso Campus', sells = 'Sample items'
where id::text like '5a000000-0000-4000-8000-%';

insert into public.items (seller_id, name, category, price, condition, description, location, photos, created_at)
select ('5a000000-0000-4000-8000-00000000000' || seller)::uuid, name, category, price, condition, description, location,
  array[photo], now() - age::interval
from (values
  (1, 'iPhone SE with cable', 'Phones & Laptops', 1150, 'Good', 'Screen is clean and the battery lasts most of the day. Cable included, no box.', 'Miotso Campus', 'https://live.staticflickr.com/1699/24217686692_c8f292f3c1_b.jpg', '3 hours'),
  (2, 'Silver laptop, 8GB RAM', 'Phones & Laptops', 3200, 'Good', 'Two years of coursework on it. Runs Word, Chrome and Zoom without trouble.', 'Miotso Campus', 'https://live.staticflickr.com/8802/17652700524_53616d0344_b.jpg', '1 day'),
  (3, 'Small white netbook', 'Phones & Laptops', 650, 'Fair', 'Slow with many tabs open, fine for typing notes. Charger included.', 'Mataheko Campus', 'https://live.staticflickr.com/2307/2193891309_516400c479_b.jpg', '6 days'),
  (3, 'Studio headphones', 'Phones & Laptops', 220, 'Like new', 'Used a handful of times. Good bass and soft ear pads.', 'Mataheko Campus', 'https://live.staticflickr.com/5763/22921682035_334b6161c9_b.jpg', '5 hours'),
  (1, 'Light wired headphones', 'Phones & Laptops', 90, 'Good', 'Folds small enough for a pocket. Foam pads were replaced last month.', 'Kumasi Campus', 'https://live.staticflickr.com/65535/52459692877_015fdf1c3a_b.jpg', '4 days'),
  (2, 'First-year textbooks, set of four', 'Books', 180, 'Fair', 'Some pencil notes inside, no missing pages. Selling the set together.', 'Miotso Campus', 'https://cdn.stocksnap.io/img-thumbs/960w/NAOWFGI5EF.jpg', '2 days'),
  (3, 'White sneakers, size 42', 'Fashion', 160, 'Like new', 'Wrong size for me. Worn twice and the soles are clean.', 'Miotso Campus', 'https://live.staticflickr.com/8779/18089201249_cbc9141490_b.jpg', '8 hours'),
  (1, 'Flower-print backpack', 'Fashion', 85, 'Good', 'Front pocket and two side pockets. All the zips work.', 'Miotso Campus', 'https://live.staticflickr.com/8131/28404475294_2670c7bc9f_b.jpg', '1 day'),
  (2, 'Bed frame with headboard', 'Hostel Items', 480, 'Good', 'Comes apart with one tool. You will need a friend to help carry it.', 'Miotso Campus', 'https://live.staticflickr.com/65535/50135776402_52ac1fe634_b.jpg', '2 hours'),
  (1, 'Rice cooker, 1.8 litres', 'Hostel Items', 210, 'Good', 'Cooks enough for three people. Spoon and cup included.', 'Miotso Campus', 'https://upload.wikimedia.org/wikipedia/commons/thumb/e/ec/Rice_cooker_and_spoon_for_rice_%282026-12%29_DE-NW.jpg/960px-Rice_cooker_and_spoon_for_rice_%282026-12%29_DE-NW.jpg', '10 hours'),
  (3, 'Stovetop coffee maker', 'Hostel Items', 70, 'Good', 'Makes three small cups. Works on gas or a hot plate.', 'Kumasi Campus', 'https://images.rawpixel.com/editor_1024/czNmcy1wcml2YXRlL3Jhd3BpeGVsX2ltYWdlcy93ZWJzaXRlX2NvbnRlbnQvbHIvcHgxNjM2NTgyLWltYWdlLWt3dnh1ajBtLmpwZw.jpg', '3 days'),
  (1, 'Jollof with chicken, per pack', 'Food', 35, 'Not applicable', 'Cooked fresh on weekdays. Order before 11am and collect at lunch.', 'Miotso Campus', 'https://upload.wikimedia.org/wikipedia/commons/thumb/3/3a/Ghanaian_Jollof_rice_04.jpg/960px-Ghanaian_Jollof_rice_04.jpg', '1 hour'),
  (3, 'Raw shea butter', 'Beauty', 25, 'New', 'Unscented and unrefined, from the north. Price is for one tub.', 'Miotso Campus', 'https://upload.wikimedia.org/wikipedia/commons/thumb/7/7c/Am_image_of_shea_butter_009.jpg/960px-Am_image_of_shea_butter_009.jpg', '5 days'),
  (2, 'Phone battery replacement', 'Services', 60, 'Not applicable', 'Done while you wait, about 30 minutes. The battery itself is extra.', 'Miotso Campus', 'https://live.staticflickr.com/5696/22389367255_6ba8a17d76_b.jpg', '12 hours')
) as i (seller, name, category, price, condition, description, location, photo, age);

insert into public.wanted (user_id, title, details, budget, category) values
  ('5a000000-0000-4000-8000-000000000002', 'Small fridge for a hostel room', 'Any brand, as long as it cools well. I can pick it up.', 700, 'Hostel Items'),
  ('5a000000-0000-4000-8000-000000000003', 'Financial accounting textbook', 'Any recent edition, for second semester.', 80, 'Books'),
  ('5a000000-0000-4000-8000-000000000001', 'White lab coat, medium', '', 60, 'Fashion');
