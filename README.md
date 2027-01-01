# CampusKart

A marketplace for Central University students. Student project, not an official university website.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22 or newer. In this folder, run:

    npm install
    npm start

Open http://localhost:4173. Nothing is really emailed: the "emails" appear in the terminal and at
http://localhost:4173/dev/emails. Sign up with any made-up `@central.edu.gh` address.
Signing up as `admin@central.edu.gh` makes you an admin (only on your computer).
To start again from zero, stop the server and delete the `.campuskart-test-data` folder in your user folder
(`C:\Users\your-name`). It is kept there because OneDrive can damage a running database.

`npm test` tries to break the security rules and tells you if any attempt works.

## Put it online

1. **Database.** Create a free project at [supabase.com](https://supabase.com). Open SQL Editor, paste all of
   `supabase/1-setup.sql` and run it once. For test items, also run `supabase/2-sample-data.sql`.
   Remove them any time with `supabase/3-delete-sample-data.sql`.
2. **School email message.** Authentication > Hooks > add "Before User Created" > Postgres > choose `before_user_created`.
   (Other emails are refused even without this step. The hook makes the message clear.)
3. **Email settings.** Authentication > Sign In / Providers > Email: keep "Confirm email" ON, set minimum password length to 8.
4. **Real email sending (needed).** Supabase's built-in email is only for testing and sends a few messages an hour.
   Under Authentication > Emails > SMTP Settings, connect an email service such as Brevo or Resend.
   Then check with a real student address that messages arrive and do not land in spam.
5. **Google login.** In [Google Cloud Console](https://console.cloud.google.com) create an OAuth client (type: Web application).
   Use the callback address Supabase shows under Authentication > Sign In / Providers > Google,
   then paste the client ID and secret there. This only works if the school's emails are Google accounts.
6. **Connect the site.** Put your project URL and publishable (anon) key in `public/js/config.js`. Never use the secret key.
7. **Host it.** Upload the `public` folder to Netlify, Cloudflare Pages or Vercel. There is no build step. Do not upload `dev`.
8. **Web address.** In Supabase > Authentication > URL Configuration, set your site address as the Site URL
   and add it to Redirect URLs. Without this, links in emails will not work.
9. **Make yourself admin.** Sign up on the live site, then run this in SQL Editor with your own email:

       update public.profiles set is_admin = true
       where id = (select id from auth.users where email = 'you@central.edu.gh');

   The admin page is under Profile > Admin page.

## What each part does

| File | Job |
|---|---|
| `supabase/1-setup.sql` | The tables and every security rule. The most important file. |
| `public/index.html` | The page frame: top bar, search, menu, footer |
| `public/css/style.css` | All the design |
| `public/js/config.js` | Your keys, campus locations, categories |
| `public/js/app.js` | Checks who is logged in and opens the right page |
| `public/js/lib.js` | Shared tools: database calls, pop-ups, forms, photo shrinking, item cards |
| `public/js/pages-account.js` | Welcome, sign up, login, seller setup, profile, rules |
| `public/js/pages-items.js` | Home, search, item page, seller page, dashboard, post/edit |
| `public/js/pages-talk.js` | Messages, Wanted board, admin |
| `dev/` and `test/` | Only for trying and testing on your computer |

To change banned words, edit `is_banned` in `1-setup.sql` and run that one function again with `create or replace function`.
