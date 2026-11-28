# MilkRoute (phase 1)

Phone app for a milk vendor and their delivery staff. Built by Zydentix.

- **Delivery round**: PIN sign-in, today's stops by area and route order, ✓ delivered / ✗ not delivered with reason, milk and add-on quantities, bottles given and empties collected, collect payment. Works with no signal and syncs when back online.
- **Owner (vendor admin)**: customers (add, edit, stop, restart), pause / more / less milk for dates, add-ons (curd, butter…), tomorrow's milk total by area, payments (cash / UPI), items and prices, delivery team and PINs, business details (UPI ID, 10 PM cutoff, bottle size).
- **Bills and receipts**: monthly bill per customer (previous balance, litres × rate, add-ons, payments, amount to pay or advance) and a payment receipt after every payment, shared from the owner's own WhatsApp with one tap (wa.me link, no API).
- **Multi-tenant**: every row has `vendor_id`, which the server takes from the sign-in token only. Super admin (Zydentix) creates vendors and can open any vendor for support.

WhatsApp Business API is phase 2.

## Stack and why

| Part | Choice | Why |
|---|---|---|
| App | React + Vite PWA (installable from Chrome, "Add to Home screen") | One code base for phone and desktop, no Play Store needed to start, small and fast on cheap Android phones. Can be wrapped for Play Store later (Trusted Web Activity). |
| Offline | IndexedDB (Dexie) + outbox queue + service worker | Every tap is saved on the phone first, then sent. |
| Server | Cloudflare Pages Functions (`functions/api`) + D1 (SQLite) | Zydentix already uses Cloudflare. Free tier covers many vendors (100k requests/day, 5 GB D1). |
| Auth | Business code + phone + 4–6 digit PIN, PBKDF2 hash, 90-day signed token, 15 min lock after 5 wrong PINs | Simple for delivery staff. Removing a person blocks them at once. |

## Layout

```
shared/      plan, totals, billing and message logic (+ tests), shared by app and server
functions/   API: /api/login, /api/me, /api/sync, /api/staff, /api/vendor, /api/super/*, /api/setup
migrations/  D1 schema
src/         app screens (Round, Tomorrow, Customers, Bills, More, Super, Login)
```

## Run locally

```
npm install
printf 'JWT_SECRET=some-long-random-string\nSETUP_KEY=pick-a-setup-key\n' > .dev.vars
npm run db:migrate:local
npm run build && npm run pages:dev     # http://localhost:8788
npm test
```

Create the super admin once: `POST /api/setup {"key": SETUP_KEY, "name", "phone", "pin"}`. Then sign in with business code `admin`, add a vendor, and the vendor's owner signs in with that vendor's business code.

`VITE_PREVIEW=1 npx vite build --base ./` builds a sample-data-only preview (no server).

## Deploy (Cloudflare)

1. `npx wrangler d1 create milkroute` and put the id in `wrangler.toml`.
2. `npm run db:migrate`
3. `npx wrangler pages project create milkroute` then `npm run deploy`.
4. In the Pages project settings add secrets `JWT_SECRET` (long random) and `SETUP_KEY`, and bind D1 as `DB` (wrangler.toml does this on deploy).
5. Point `app.zydentix.in` (or similar) at the Pages project.
