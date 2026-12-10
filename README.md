# PayLink — PayPal Payment Links

A small marketing page plus an optional Node backend that creates PayPal
payment links for invoices.

## What was wrong

The original `index.html` contained four different things in one file:

1. an HTML fragment (no `<html>`, `<head>`, or `<body>`),
2. a block of CSS with no `<style>` tag,
3. a block of JavaScript with no `<script>` tag,
4. a Node/Express route file.

Because the CSS and JS were not wrapped or linked, the browser showed them as
plain text and the page had no styling or behaviour. This version splits those
pieces into proper files.

## Structure

```
index.html              full page
styles.css              all styles
app.js                  form logic, demo fallback, copy button
server/index.js         optional Express server
server/routes/paypal.js PayPal API proxy (keeps secrets server-side)
server/.env.example     environment template
```

## Run locally (static only)

Just open `index.html`, or serve the folder:

```bash
python3 -m http.server 8080
```

The demo button works without a backend: it generates a clearly-labelled
sample link instead of a live PayPal link.

## Run with real PayPal links

```bash
cd server
npm install
cp .env.example .env      # then edit .env with your PayPal credentials
node index.js
```

Then open http://localhost:3000.

Environment variables:

| Variable | Meaning |
| --- | --- |
| `PAYPAL_CLIENT_ID` | PayPal REST app client id |
| `PAYPAL_CLIENT_SECRET` | PayPal REST app secret (server only) |
| `PAYPAL_ENV` | `sandbox` (default) or `live` |
| `PAYPAL_RETURN_URL` | URL to send buyers to after payment |
| `PORT` | Server port (default `3000`) |

## Deploy

- **Static page:** GitHub Pages serves `index.html`, `styles.css`, and `app.js`
  directly.
- **Real links:** deploy `server/` to any Node host (Render, Railway, Fly.io,
  etc.) and set `window.PAYLINK_API_URL` before `app.js`, or keep the default
  `/api/paypal/create-payment-link` path and proxy requests to it.

## Security notes

- Never commit PayPal secrets; they live in `server/.env` (git-ignored).
- Card details are entered on PayPal, not on this site.
- This is a demo project and is not affiliated with PayPal.
