# Cyber AI Portal

Commercial website for Cyber AI. This is a separate repository from the desktop app.

Production base URL: `https://cyber-al-billing.vercel.app`
Support email: `nyaaba@tgnesolutions.com`

## URL structure

| Function | URL |
| --- | --- |
| Customer account | `/account` |
| Billing and payment history | `/account/billing` |
| Subscription plans | `/pricing` |
| Subscription management | `/account/subscription` |
| Licence activation | `/activate` |
| Support | `/support` |
| Super Admin dashboard | `/admin` |

## Brand

- Product name: Cyber AI
- Brand name: cyber-ai
- Colours: Emerald `#10B981`, Deep Navy `#101C2C`, White `#FFFFFF`, Slate Grey `#64748B`
- Themes: light and dark (theme switcher, saved in localStorage)
- Legal company: pending confirmation. Do not show an unconfirmed legal name.

## Stack

Next.js (App Router, TypeScript), Postgres (`pg`), Paystack, Node crypto for sessions,
password hashing, licence keys and signed tokens.

## Setup

1. Copy `.env.example` to `.env` and fill in values.
2. Set up a Postgres database (Neon or Supabase).
3. Run `npm install`.
4. Run `npm run db:apply` to create tables and seed plans.
5. Make a user admin: `update users set is_admin = true where email = '...';`
6. Run `npm run dev` or deploy to Vercel.
7. In Paystack, set the webhook URL to `https://<domain>/api/webhooks/paystack`.

## Routes implemented

Pages: `/`, `/pricing`, `/login`, `/register`, `/account`, `/account/billing`,
`/account/subscription`, `/activate`, `/support`, `/admin`.

API:
- `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`
- `POST /api/checkout` (starts Paystack payment)
- `POST /api/payments/verify` (server-side check on return page)
- `POST /api/webhooks/paystack` (signature check and idempotency)
- `POST /api/license/activate`, `POST /api/license/validate`,
  `POST /api/license/deactivate`, `GET /api/license/status`
- `GET /api/customer/subscription`, `POST /api/customer/subscription/upgrade`,
  `POST /api/customer/subscription/cancel`
- `POST /api/admin/action`

## Status

Code scaffolded. Not deployed yet. No live payment or licence test has been run.

Not built yet: licence activation screen in the desktop app, usage metering,
subscription plan-limit enforcement, renewal cron, revenue/usage admin reports.
