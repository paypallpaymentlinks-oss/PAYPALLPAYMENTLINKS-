# PayLink — PayPal Payment Links

A working invoice-to-payment-link site. Enter your PayPal email or PayPal.Me
username, fill in the invoice, and get a real PayPal checkout link you can share.
Everything runs in the browser; there is no server required for the static site.

## How the real links work

- **PayPal email** → builds a PayPal *Payments Standard* checkout URL
  (`cmd=_xclick`) with the amount, currency, invoice number, and description.
  Money is sent to that PayPal account.
- **PayPal.Me username** (e.g. `@yourname`) → builds a
  `https://www.paypal.me/yourname/AMOUNT` link.

PayPal processes the payment. This site never sees a password or card number.

## What changed from the original

The original `index.html` had four things in one file: an HTML fragment, raw CSS,
raw JavaScript, and a Node/Express route. With no `<style>`/`<script>` tags or
document structure, the browser displayed the code as text and nothing worked.

Now:

```
index.html              full page (hero, builder, pricing, FAQ, footer)
styles.css              responsive styling
app.js                  validation, preview, real PayPal links, history
server/index.js         optional Express server
server/routes/paypal.js optional PayPal REST API proxy (for API-based links)
server/.env.example     environment template
```

## Features

- Full invoice form: invoice number, client, email, amount + currency, description,
  due date, note, and your PayPal account.
- Live invoice preview while you type.
- Real PayPal checkout links.
- Copy, native share, and “download invoice” as a text file.
- Recent links saved in `localStorage` (this browser only), with delete/clear.
- Responsive layout with a mobile menu.

## Run locally

```bash
cd ~/PAYPALLPAYMENTLINKS-
python3 -m http.server 8080
# open http://localhost:8080
```

## Optional: PayPal REST API backend

The static site works on its own. If you want server-created *Payment Links*
(resources created through the PayPal API), use the bundled server:

```bash
cd server
npm install
cp .env.example .env      # add your PayPal credentials
node index.js
```

Then set the API URL before `app.js`, for example in `index.html`:

```html
<script>window.PAYLINK_API_URL = "https://your-server.example.com/api/paypal/create-payment-link";</script>
```

| Variable | Meaning |
| --- | --- |
| `PAYPAL_CLIENT_ID` | PayPal REST app client id |
| `PAYPAL_CLIENT_SECRET` | PayPal REST app secret (server only) |
| `PAYPAL_ENV` | `sandbox` (default) or `live` |
| `PAYPAL_RETURN_URL` | URL to send buyers to after payment |
| `PORT` | Server port (default `3000`) |

## Deploy

GitHub Pages serves `index.html`, `styles.css`, and `app.js` directly. No build
step. Push to `main` and the site updates.

## Security notes

- Never commit PayPal secrets; they live in `server/.env` (git-ignored).
- Card details are entered on PayPal, not on this page.
- PayLink is an independent tool and is not affiliated with PayPal.
