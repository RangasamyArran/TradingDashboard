# Nifty Options Live Dashboard

A local trading dashboard that tracks Nifty (and Bank Nifty / Fin Nifty) options chain
data every 15 minutes from 9:15 to 15:30, with live Zerodha Kite integration.

---

## Features

- Auto-refresh every 15 minutes with countdown timer
- 15-min interval table: Future Price, OI, Price Move, OI Move, PCR, CE IV%, PE IV%
- Intraday price chart + OI build-up bar chart
- Daily report summary (open/close/high/low, avg PCR, peak OI slot, biggest move)
- Export full day data as CSV
- Demo mode with simulated data (no API key needed)
- Dark mode support

---

## Quick Start (Demo Mode)

No API key needed. Just open the file in a browser:

```
open index.html
```

Or serve it with a local server (recommended to avoid CORS on file:// URLs):

```
npx serve .
```

Then click **Demo Mode** in the app.

---

## Live Mode (Zerodha Kite)

Kite's API blocks direct browser requests (CORS). You need the included proxy.

### Step 1 — Install Node.js

Download from https://nodejs.org (v18+ recommended). No npm packages needed — the
proxy uses only built-in Node modules.

### Step 2 — Get your Kite API credentials

1. Go to https://kite.trade and log in
2. Create an app (or use existing) → note your **API Key** and **API Secret**
3. Every trading day, generate a fresh **Access Token**:
   - Open: `https://kite.trade/connect/login?api_key=YOUR_API_KEY&v=3`
   - Complete login → you'll be redirected to your app's URL with `?request_token=xxx`
   - Exchange the request token for an access token using the Kite SDK or API:

```bash
# Using curl (replace placeholders):
curl -X POST https://api.kite.trade/session/token \
  -H "X-Kite-Version: 3" \
  -d "api_key=YOUR_API_KEY&request_token=THE_REQUEST_TOKEN&checksum=SHA256(api_key+request_token+api_secret)"
```

   The response contains `access_token` — copy it.

> The access token is valid for one trading day and must be refreshed each morning.

### Step 3 — Start the proxy

```bash
node proxy.js
```

You should see:
```
✅  Kite proxy running at http://localhost:3000
```

### Step 4 — Open the dashboard

```bash
npx serve .
# then open http://localhost:3000   (or the port shown by npx serve)
```

Or just open `index.html` directly in your browser.

### Step 5 — Connect in the app

1. Enter your **API Key** and **Access Token** in the connection form
2. Click **Connect Live**
3. Select the expiry date from the dropdown
4. Data fetches immediately, then auto-refreshes every 15 minutes

---

## File Structure

```
nifty-dashboard/
├── index.html      Main dashboard UI
├── style.css       Styles (light + dark mode)
├── app.js          All JavaScript logic
├── proxy.js        Local CORS proxy for Kite API
└── README.md       This file
```

---

## Proxy Details

The proxy at `proxy.js` does one thing: forward GET requests from the browser
to `api.kite.trade`, injecting your credentials as the `Authorization` header.

```
Browser → http://localhost:3000/kite/quote?i=NSE:NIFTY
        → https://api.kite.trade/quote?i=NSE:NIFTY  (with Authorization header)
```

It reads two custom headers you pass from the browser:
- `x-api-key` — your Kite API Key
- `x-access-token` — your daily Access Token

No credentials are stored anywhere — they only live in memory while the page is open.

---

## Troubleshooting

| Issue | Fix |
|---|---|
| "Could not get future price" | Check that your access token is fresh (regenerate daily) |
| Proxy connection refused | Make sure `node proxy.js` is running |
| Options not showing / wrong strike | Select the correct expiry in the dropdown |
| Charts not rendering | Open browser console — likely a Chart.js CDN load issue; check internet connection |

---

## Changing the Refresh Interval

Edit `app.js` line 12:

```js
const REFRESH_INTERVAL_MS = 15 * 60 * 1000; // 15 minutes
```

Change to e.g. `5 * 60 * 1000` for 5-minute intervals.

---

## Notes

- This dashboard is for informational purposes. It is not financial advice.
- Kite API terms of service apply. Do not share your access token.
- The proxy only runs locally on your machine — no data leaves your computer.
