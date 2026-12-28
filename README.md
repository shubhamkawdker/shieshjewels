# WhatsApp Team Inbox (POC)

One company WhatsApp number shared by a sales team. The admin sees every chat,
salespeople see only their own, and customers see only the company.

Next.js 15, Prisma, Postgres (Supabase). Starts in **test mode**, with simulated WhatsApp.

## Run it

1. In your Supabase project's Database settings, get the pooler connection string
   (transaction mode, port 6543) and the session-mode one (port 5432).
2. Put them in `DATABASE_URL` and `DIRECT_URL` in `.env` (see `.env` for the other
   required variables: `SESSION_SECRET`, `COOKIE_SECURE`, `SEED_PASSWORD`, `WHATSAPP_MODE`).
3. Then:

```bash
npm install
npm run db:push    # creates the tables
npm run db:seed    # creates the demo users
npm run dev        # http://127.0.0.1:3000
```

Demo logins (password = `SEED_PASSWORD` in `.env`): `admin@demo.local`,
`priya@demo.local`, `rahul@demo.local`.

## Demo steps

1. Log in as Priya and create a group for 10 customer people. Two linked groups appear.
2. Log in as Admin in another browser or a private window, and open **Customer simulator**.
3. Join a group as a customer and send a message. It appears in Priya's chat.
4. Reply as Priya. The simulator shows "Your company"; the app shows "Priya".
5. Log in as Rahul: Priya's chat is not visible.

## Deploying to Cloudflare Workers

The repo is wired up for Cloudflare Workers via the OpenNext adapter
(`open-next.config.ts`, `wrangler.jsonc`) and Prisma's `pg` driver adapter
(`src/lib/db.ts`), so it runs as a Worker instead of a Node server.

Pushing to `main` triggers a build on Cloudflare (Workers Builds, connected to
this GitHub repo). Build command: `npm run cf:build`. Deploy command:
`npx wrangler deploy`. Set `DATABASE_URL`, `SESSION_SECRET`, `COOKIE_SECURE`
and `WHATSAPP_MODE` as environment variables/secrets in the Worker's
Settings > Variables and secrets.

To build and deploy from the command line instead: `npm run cf:deploy`.

## Going live (real WhatsApp)

1. Use a **fresh database** (test-mode groups do not exist on WhatsApp).
2. Set a strong `SEED_PASSWORD` before seeding, and `COOKIE_SECURE="true"`.
3. Set `WHATSAPP_MODE="live"` and the `WHATSAPP_*` values in `.env`.
   `WHATSAPP_VERIFY_TOKEN` is any random string you choose.
4. Set the Meta app's webhook to `https://<your-deployment-url>/api/webhook` and subscribe to
   `messages`, `group_lifecycle_update` and `group_participants_update`.

## Not yet verified against real WhatsApp

The request and webhook formats in `src/lib/whatsapp.ts` and `src/lib/inbox.ts` come from
third-party documentation. Test these first with the real number:

- Group creation and the invite link
- Incoming group messages and join/leave events
- Delivery statuses
- Meta's 24-hour reply window: whether plain text is accepted in groups, including shared replies

## Not in this POC

Media files, message templates (the invite link is copied and sent by hand), password reset,
login rate limiting and instant updates (the screen refreshes every 3 seconds).

## Automated check

With the app running in test mode on a **throwaway** database: `npm run test:flow`
