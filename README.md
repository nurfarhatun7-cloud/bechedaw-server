# Bechedaw.com

A community marketplace in Bangladesh to buy and sell pre-owned goods.

## Purpose
To give people one trusted, searchable place to buy and sell used products, with approved sellers, moderated listings and online payment.

## Links
- Live website: https://bechedaw-client-rosy.vercel.app
- Live server: https://bechedaw-server-seven-iota.vercel.app
- Client code: https://github.com/nurfarhatun7-cloud/bechedaw-client
- Server code: https://github.com/nurfarhatun7-cloud/bechedaw-server

## Key features
- Register and login as buyer or seller
- Admin approves sellers and listings, and features listings
- Search, filter, sort and pagination
- Orders with SSLCommerz sandbox payment
- Reviews after delivery
- Dashboards with statistics
- AI shopping assistant (Gemini)

## Test accounts
| Role | Email | Password |
|---|---|---|
| Admin | admin2@bechedaw.com | Bechedaw@Admin2026 |
| Seller | seller@bechedaw.com | Bechedaw@Seller2027 |
| Buyer | buyer@bechedaw.com | Bechedaw@Buyer2027 |

## npm packages
- Client: next, react, react-dom, tailwindcss, daisyui, better-auth, mongodb, typescript
- Server: express, mongodb, typescript

## Run locally
1. `npm install`
2. Create `.env.local` (client) or `.env` (server)
3. `npm run dev`

## Environment variables
- Client: MONGODB_URI, DB_NAME, BETTER_AUTH_SECRET, BETTER_AUTH_URL, NEXT_PUBLIC_API_URL
- Server: MONGODB_URI, DB_NAME, CLIENT_URL, SERVER_URL, SSL_STORE_ID, SSL_STORE_PASSWORD, GEMINI_API_KEY
