# WhatsApp Team Inbox (POC)

One company WhatsApp number shared by a sales team. The admin sees every chat,
salespeople see only their own, and customers see only the company.

Next.js 15, Prisma, MySQL/MariaDB. Starts in **test mode**, with simulated WhatsApp.

## Run it

1. In phpMyAdmin, create a database named `wa_team_inbox` (collation `utf8mb4_unicode_ci`)
   and a user with full rights on it.
2. Put that user and password in `DATABASE_URL` in `.env`.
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

## Going live

1. Use a **fresh database** (test-mode groups do not exist on WhatsApp).
2. Set a strong `SEED_PASSWORD` before seeding, and `COOKIE_SECURE="true"`.
3. Set `WHATSAPP_MODE="live"` and the `WHATSAPP_*` values in `.env`.
   `WHATSAPP_VERIFY_TOKEN` is any random string you choose.
4. Run `npm run build && npm start`, then `ngrok http 3000`.
5. In the Meta app, set the webhook to `https://<ngrok-address>/api/webhook` and subscribe to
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
