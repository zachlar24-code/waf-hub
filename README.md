# WAF Coach's Hub (static site)

Plain HTML, CSS and JavaScript. No build step, no frameworks. The Hub shows and stores a coach's reports, game plans, practice plans, notes and profile. No AI runs here: coaches work in Claude (MCP connector) or ChatGPT (Custom GPT), and those save to the Hub through the API.

## Files

| File | What it does |
|:--|:--|
| `index.html` | Sign-in and passes when signed out; the Hub when signed in |
| `report.html` | Report viewer: `report.html?id=<id>`, tabs, print |
| `config.js` | API base URL and Stripe Payment Links |
| `app.js` | All page logic (both pages) |
| `md.js` | Small, safe markdown renderer (escapes all HTML, http/https links only) |
| `style.css` | Dark graphite + gold theme, sand light theme, print styles |
| `favicon.svg` | Tab icon |
| `_headers` | Cloudflare Pages security headers and CSP |
| `dev/mock.js` | Fake API for testing, loaded only with `?mock=1` |

## config.js

```js
window.WAF = {
  api: 'https://jgtkawvydhrxjtpvqqfg.supabase.co/functions/v1/waf',
  buy: { season: '', film: '', pack: '' }
};
```

- `api`: the Supabase Edge Function. If it moves to another origin, also update `connect-src` in `_headers`.
- `buy`: Stripe Payment Link URLs (must start with `https://`). An empty one shows "Coming soon" instead of a buy button.

## Deploy on Cloudflare Pages

1. Cloudflare dashboard > Workers & Pages > Create > Pages > Upload assets.
2. Name the project, then drag in the `hub` folder (its contents, with `index.html` at the top).
3. Deploy. To update, open the project > Create deployment, and upload the folder again.
4. Optional: Custom domains > add a subdomain such as `hub.wafbasketballanalytics.com`.

You can leave out `dev/` and `README.md` when uploading. If `dev/` is uploaded, `?mock=1` shows fake data only in that browser; it never touches real data.

## API needs

- Every call except `POST /key-email` sends the header `x-waf-key`. The function must answer CORS preflight (`OPTIONS`) and allow the Hub's origin, the methods `GET, POST, DELETE`, and the headers `content-type, x-waf-key`.
- A 401 from any call signs the coach out.
- The welcome email links to `https://<hub>/index.html#k=<KEY>`. The Hub saves the key in localStorage (`waf_key`) and removes it from the address bar.

## Test locally

Serve the folder with any static server and open `index.html?mock=1`. In mock mode any key works, `bad` returns 401, and `empty` shows a Hub with nothing saved.
