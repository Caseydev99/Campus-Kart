// The only file you must edit before going live.
// Supabase > Project Settings > API. This key is meant to be public; the rules in 1-setup.sql protect the data.
// NEVER put the "service_role" or "secret" key here.
export const SUPABASE_URL = 'PASTE-YOUR-PROJECT-URL-HERE';
export const SUPABASE_KEY = 'PASTE-YOUR-PUBLISHABLE-KEY-HERE';

// Suggestions shown in location boxes. Students can also type their own. Add your hostels here.
export const LOCATIONS = ['Miotso Campus', 'Mataheko Campus', 'Kumasi Campus', 'Off campus'];

// If you change these two lists, change them in supabase/1-setup.sql too.
export const CATEGORIES = ['Phones & Laptops', 'Books', 'Fashion', 'Hostel Items', 'Food', 'Beauty', 'Services', 'Other'];
export const CONDITIONS = ['New', 'Like new', 'Good', 'Fair', 'Not applicable'];
