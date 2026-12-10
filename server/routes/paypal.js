// server/routes/paypal.js
// Creates PayPal payment links. Called only from the server so the
// PayPal client secret never reaches the browser.
const express = require("express");
const router = express.Router();

const PAYPAL_BASE =
  process.env.PAYPAL_ENV === "live"
    ? "https://api-m.paypal.com"
    : "https://api-m.sandbox.paypal.com";

let cachedToken = null;
let tokenExpiry = 0;

async function getPayPalAccessToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;

  const clientId = process.env.PAYPAL_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error("Missing PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET");
  }

  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString("base64");
  const res = await fetch(`${PAYPAL_BASE}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: "grant_type=client_credentials"
  });

  if (!res.ok) {
    throw new Error(`PayPal auth failed (${res.status})`);
  }

  const data = await res.json();
  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (data.expires_in - 60) * 1000;
  return cachedToken;
}

router.post("/create-payment-link", async (req, res) => {
  try {
    const { amount, currency = "USD", description } = req.body || {};
    const value = parseFloat(amount);

    if (!value || value <= 0) {
      return res.status(400).json({ message: "Invalid amount." });
    }

    const accessToken = await getPayPalAccessToken();

    const response = await fetch(`${PAYPAL_BASE}/v1/checkout/payment-resources`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "PayPal-Request-Id": `paylink-${Date.now()}-${Math.random()
          .toString(36)
          .slice(2, 9)}`
      },
      body: JSON.stringify({
        integration_mode: "LINK",
        type: "BUY_NOW",
        reusable: "MULTIPLE",
        return_url:
          process.env.PAYPAL_RETURN_URL || "https://example.com/thank-you",
        line_items: [
          {
            name: description || "Invoice payment",
            unit_amount: {
              currency_code: currency,
              value: value.toFixed(2)
            }
          }
        ]
      })
    });

    if (!response.ok) {
      const body = await response.text();
      console.error("PayPal API error:", body);
      return res.status(502).json({ message: "PayPal API error." });
    }

    const data = await response.json();
    const linkObj = (data.links || []).find((l) => l.rel === "payment_link");

    if (!linkObj || !linkObj.href) {
      return res.status(502).json({ message: "No payment link returned." });
    }

    res.json({ payment_link: linkObj.href });
  } catch (err) {
    console.error("Error creating payment link:", err);
    res.status(500).json({ message: "Internal server error." });
  }
});

module.exports = router;
