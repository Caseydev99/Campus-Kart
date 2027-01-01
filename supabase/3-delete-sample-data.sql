-- Deletes every sample account, and with them their items, Wanted posts, chats and reviews.
-- Real students are not touched.
delete from auth.users where email in
  ('sample-seller-1@central.edu.gh', 'sample-seller-2@central.edu.gh', 'sample-seller-3@central.edu.gh');
