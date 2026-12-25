# RideUp Nassau

An Uber-style ride app for New Providence: riders book and track trips, drivers accept and run them, and admins
approve drivers, handle safety reports and pay drivers out. Vue 3 + Vite + Tailwind on the front end, Supabase
(Postgres, auth, storage, realtime) for data, Vercel serverless functions in `api/`. Every trip is paid in cash to
the driver at drop-off; RideUp's share comes off drivers' balances (Admin › Payouts).

Without Supabase keys the app runs in **demo mode** (sample data, no backend) so you can click through every screen.

## What it does

**Riders**
- Book with Google Places search, see upfront prices for Go ($2.50 + $1.40/mile + $0.35/min with live traffic, $11 minimum, plus a $2 booking fee; LPIA pickups add $5 and cost at least $24; XL and Premium appear once an admin turns them on), promo codes, referrals (off since migration 023; turn on with `app_settings.referral_rewards` and `REFERRALS_ON`), book as a
  guest (name and mobile number only) or with an account, schedule rides.
- First-ride offer: when Admin › Promos picks a code, every new visitor gets it automatically (none by default;
  WELCOME5 was turned off in migration 023), shown on the home and airport pages. Popular trips open booking with the route filled in and
  priced (`/book?from=airport&to=cable-beach`, places in `src/lib/places.js`).
- Live trip screen: driver photo, car and big plate, live ETA, wait timer at pickup, call and in-app chat (phone and
  chat only while the trip is active; chat stays open 30 minutes after drop-off for lost items).
- Safety: share a live trip link (`/track/<token>`, no login needed), optional pickup PIN, report a problem,
  emergency call (919).
- Pay in cash to the driver at drop-off (the fare less any promo or credit); no card needed.
- Cancel for free. More than 2 minutes after a driver accepts it counts as a late cancellation (the app says so
  before you confirm). If the driver cancels, the app finds another driver automatically at the same price.
- Booking pauses for a rider whose driver reports an unpaid fare, or after two late cancellations or missed pickups
  in 30 days (and for their other accounts on the same phone). For every rider, three cancellations in an hour
  pause booking for a while.
- After the trip: rate the driver (tips are welcome in cash), receipt page and receipt email.
- Password reset, email confirmation, saving a guest account, optional SMS phone verification.

**Drivers**
- Apply (the application survives email confirmation), upload documents with review status and expiry warnings,
  profile photo (re-reviewed when changed).
- Go online, see nearby requests with distance and earnings but only an approximate pickup until accepting, accept
  or decline, navigate, arrive, start (with PIN if required), complete, rate the rider.
- No-show: after 5 minutes waiting at pickup the driver can cancel as a no-show (it counts against the rider).
- Every trip is cash: the request shows the cash to collect; at drop-off the driver taps "Cash collected" (the
  rider's receipt goes out) or reports "Rider didn't pay" (up to 24 hours later, from Earnings). RideUp's share
  comes off the driver's balance; a driver holding more than they've earned owes RideUp.
- Earnings: today and this week, balance (or what's owed to RideUp) and payouts.
- Drivers whose app has been closed for 30 minutes are set offline automatically.

**Admins** (`/admin`, needs the admin role)
- Live: requests waiting for a driver, trips under way, requests nobody took today (call them back) and who's
  online, updating instantly. Assign a request to a driver, cancel a trip, or complete a stuck one (the cash counts as
  collected).
- Ride alerts: a push notification and an email to the team for every request, and when one goes unanswered.
- Cash: see unpaid fares (Rides, Live, Money), pause or restore a rider's booking (Riders), give refunds as RideUp
  credit (Rides), and record cash a driver hands over (Payouts).
- Dashboard, rides (CSV download), riders (contact, credit, suspend), drivers (document review with checklist,
  expiry dates, background check, vehicle class, approve / reject with a note, low-rating flags), money and payouts
  (CSV downloads), support, safety reports (with reporter, trip and phone numbers), and trip settings.
- Booking funnel (Money): how many people visited, opened booking, saw a price, requested and rode, so you can see
  where riders stop. Anonymous daily counts, each person once a day; nothing personal is stored.
- Private team notes on riders, drivers and rides; Messages (a push to all riders or drivers); Activity (who did
  what); Team (give someone Admin or Support access; Support runs day-to-day operations without money, settings,
  approvals or refunds).

## Setup

### 1. Install

```bash
npm install
```

### 2. Supabase

1. Create a project at [supabase.com/dashboard](https://supabase.com/dashboard).
2. In **SQL Editor**, run these files **in order**: `supabase-schema.sql`, then everything in
   `supabase/migrations/` (`001` … `023`). Each migration can be re-run safely.
3. Make yourself an admin (SQL Editor, use your account's email):
   ```sql
   update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where email = 'you@example.com';
   ```
   Log out and back in for it to take effect. After that, add the rest of the team from Admin → Team.
4. **Authentication → URL Configuration**: set **Site URL** to your domain and add these **Redirect URLs**
   (they're where emailed links land):
   `https://YOUR_DOMAIN/reset-password`, `https://YOUR_DOMAIN/set-password`, `https://YOUR_DOMAIN/driver/apply`,
   `https://YOUR_DOMAIN/book` (or simply `https://YOUR_DOMAIN/**`).
5. **Authentication → Sign In / Providers**: enable **Anonymous sign-ins** (guest booking). "Confirm email" can be
   on or off; the app handles both.
6. Optional, for SMS phone verification: **Authentication → Phone**, connect an SMS provider (e.g. Twilio). Only
   then turn on "Require verified phone numbers" in Admin → Settings.
7. **Project Settings → API**: copy the Project URL, the anon key and the service role key.

### 3. Google Maps

Create an API key in [Google Cloud](https://console.cloud.google.com) with **Maps JavaScript API**, **Places API**,
**Geocoding API** and **Directions API** enabled. Restrict it to your domain (it ships in the browser) and set a
budget alert.

### 4. Environment variables

```bash
cp .env.example .env
```

`.env.example` explains every value. For Vercel, add the same variables under **Settings → Environment Variables**:

| Variable | Needed for |
|---|---|
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` | the app (leave empty for demo mode) |
| `VITE_GOOGLE_MAPS_API_KEY` | maps, address search, routes |
| `SUPABASE_SERVICE_ROLE_KEY` | every protected `/api/*` route (they refuse to run without it) |
| `CRON_SECRET` | the every-minute job below |
| `CANCEL_GRACE_SECONDS`, `FREE_WAIT_SECONDS` | when a cancellation counts as late, and free waiting at pickup before a no-show (defaults 2 min, 5 min); set `VITE_CANCEL_GRACE_SECONDS` / `VITE_FREE_WAIT_SECONDS` to match |
| `DRIVER_CANCEL_CREDIT_CENTS` | the RideUp guarantee: RideUp credit added when a driver cancels after accepting (default 500 = $5; 0 turns it off; at most once per rider per 24 hours). Shown on receipts as "RideUp guarantee". Set `VITE_DRIVER_CANCEL_CREDIT_CENTS` to match: the landing pages and ads promise this amount |
| `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | optional: receipts, refund and unpaid-fare emails, driver approval emails |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `VITE_VAPID_PUBLIC_KEY` | optional: push notifications (`npx web-push generate-vapid-keys`) |
| `APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `APNS_BUNDLE_ID`, `APNS_PRODUCTION` | optional: push in the App Store app (see MOBILE_APP.md) |
| `FCM_SERVICE_ACCOUNT` | optional: push in the Google Play app (Firebase service-account JSON; see MOBILE_APP.md) |
| `APP_URL` | optional: link base for emails (default `https://rideupnassau.com`) |
| `VITE_SENTRY_DSN`, `SENTRY_DSN` | optional: error reports to Sentry (see Monitoring) |
| `VITE_META_PIXEL_ID` | optional: Meta Pixel for Instagram / Facebook ads (page views, prices seen, sign-ups, booked rides) |
| `VITE_GOOGLE_TAG_ID`, `VITE_GOOGLE_ADS_BOOKING_SEND_TO` | optional: Google tag (Ads `AW-…`, GA4 `G-…`, comma-separated) and the Ads conversion for a booked ride (`AW-…/label`) |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | optional: texts to passengers when a rider books for someone else |

Optional features stay switched off until their keys are set; nothing breaks without them.

### 5. The every-minute job

`/api/dispatch-scheduled` must be called every minute with `Authorization: Bearer $CRON_SECRET` (Vercel Cron on the
Pro plan sends it automatically; Supabase `pg_cron` + `pg_net` or any external pinger also works). Each run:

- turns due scheduled rides into live requests and alerts nearby drivers,
- cancels requests nobody accepted within 5 minutes and tells the team about them (riders can request when no
  driver is online: the team gets a "Rider waiting" alert and the request stays open for those 5 minutes),
- sets drivers offline whose app hasn't checked in for 3 minutes,
- counts the cash as collected (and sends the receipt) for trips the driver didn't mark "Cash collected" within
  30 minutes; the driver can still report an unpaid fare for 24 hours,
- puts requests a driver claimed but never confirmed (their app died) back up for other drivers,
- skips scheduled rides for riders whose booking is paused,
- sends trip check-ins ("Everything OK?") when a trip stops moving for 8 minutes or runs far longer than
  expected, and opens a safety report if nobody answers within 5 minutes,
- once an hour, reminds drivers 30 days and 7 days before their licence or insurance expires (and on expiry,
  when it also takes them offline),
- records a heartbeat, which `/api/health` and the admin pages check.

Before launch, work through [LAUNCH_CHECKLIST.md](LAUNCH_CHECKLIST.md).

Without it, scheduled rides never dispatch and stale requests and online statuses linger. The admin pages show a red
warning when it hasn't run for 5 minutes.

### Monitoring

- **Uptime:** point an uptime monitor (UptimeRobot, Better Stack, … free plans are enough) at
  `https://rideupnassau.com/api/health`. It returns 200 when the database answers and the every-minute job ran in the
  last 5 minutes, and 503 with the reason otherwise. Set it to check every minute and alert you by SMS/email.
- **Errors:** create a free Sentry project (platform: JavaScript) and set `VITE_SENTRY_DSN` (app crashes on riders' and
  drivers' phones) and `SENTRY_DSN` (server errors) in Vercel, using the same DSN for both. Reports carry the user id and page,
  never names or phone numbers.

### Payments: cash only

Riders pay the driver in cash at drop-off; there are no card payments, holds, card tips, split fares or cancellation
fees. Guests book with a name and mobile number. Two late cancellations or missed pickups in 30 days, or a driver's
unpaid-fare report, pause booking for the rider and their other accounts on the same phone (`riders.cash_blocked`,
migrations 019 and 021); an admin turns it back on in Users. Refunds are given as RideUp credit. Drivers keep the
cash, so RideUp's 20% (less RideUp-funded discounts) comes off their balance; record cash they hand over in Payouts.

## Develop and test

Every pull request runs **CI** (`.github/workflows/ci.yml`): unit tests and the build, the browser tests in demo
mode, and a Postgres job that applies the schema and every migration to a fresh database, re-runs the newest
migration, and checks the money and safety rules in `supabase/tests/money_rules.sql` (fares, busy pricing, stops,
promos and abuse checks, referrals, incentives, refunds, check-ins, who can see what, account deletion, cash
payments and the booking pause).


```bash
npm run dev          # http://localhost:5173 (demo mode without .env)
npm test             # unit tests: pricing, cancellation rules, auth helpers, API helpers
npx playwright test  # end-to-end tests in e2e/ (runs against the dev server)
npm run build        # production build into dist/
```

Fares are computed in two places that must agree: `src/lib/pricing.js` (shown to riders) and the
`guard_rides_insert` trigger (what the rider pays). `tests/pricing.test.js` pins the expected values.

## Project layout

- `src/pages/rider`, `src/pages/driver`, `src/pages/admin`: the three apps; `src/components`: shared pieces.
- `src/lib`: auth (`useAuth`), driver session (`useDriver`), pricing, policy, push, settings, helpers.
- `api/`: serverless functions. To stay within Vercel's 12-function Hobby limit, every endpoint the app calls runs
  in one function, `api/[action].js`, which hands `/api/<action>` to `api/_routes/<action>.js` (trips:
  `authorize-ride` (confirm), `capture-payment` ("Cash collected"), `cancel-ride`, `cash-unpaid`; notifications:
  `trip-event`, `notify-driver`). The cron (`dispatch-scheduled`) and `csp-report` are separate functions.
  Files and folders starting with `_` are shared code, not functions. Add new endpoints to `api/_routes/` and
  register them in `api/[action].js`; `tests/router.test.js` fails if the app calls an unregistered route or the
  function count goes over 12.
- `supabase/migrations/`: database rules (row-level security, guard triggers, RPCs). Clients can't change fares,
  payments, ratings they don't own, driver approval or protected ride fields.
- `AUDIT.md`, `AUDIT_V2.md`: audits and what was fixed.
