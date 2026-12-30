# Shared chat demo on Meta's test number

Runs the PoC on Meta's free test number (+1 555-669-4523) with its own local database. The real
number, the live site and its data are not used. Members keep their own 1:1 chat with the number;
the app passes each message on to the others. It is not a real WhatsApp group.

## Set up once

1. In the Meta App Dashboard, open WhatsApp > API Setup and choose the test number as "From".
2. Under "To", add each demo phone and enter the code it receives.
3. Copy `.env.example` to `.env` and fill it in. The access token is on the same page (temporary
   tokens expire, so make a new one on demo day); the app secret is under App settings > Basic.
4. In this folder run `npm install`.

## Run (three terminals, in this folder)

1. `npm start`, then open http://127.0.0.1:3200
2. `npx wrangler tunnel quick-start http://127.0.0.1:3201` gives a public https address that
   reaches only the webhook.
3. `npm run connect -- https://<that address>` sends the test number's messages here. The address
   changes every time the tunnel restarts, so run this again then.

## Demo

1. Each person sends "Hi" to +1 555-669-4523.
2. In Communication Inbox, choose New conversation and list their numbers with country code.
3. Everyone gets a notice that messages are shared. One person writes, the others receive it.
4. Reply from the inbox: everyone receives it from the company, without the rep's name.
5. To add people from a customer phone, forward the chat's invite link (it is in the notice, and on the
   group card). The new person taps it and sends the ready-typed message. On the test number they must
   also be on Meta's recipient list, or they join but receive nothing.

"Session has expired" means the access token ran out: generate a new one, save it in `.env` and
restart `npm start`.

Afterwards run `npm run disconnect`, then stop the terminals. Delete `demo/data` to start clean.
