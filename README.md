# Star Cards

Make 1000 × 1000 star info cards: type a star name, everything else fills in.

- Table stats are scraped from the [exopla.net naked-eye catalog](https://exopla.net/star-names/database/naked-eye-catalog/) (`npm run scrape` → `src/data/stars.json`).
- Etymology / Astrophysics text is written by Gemini from the [IAU Catalog of Star Names](https://exopla.net/star-names/modern-iau-star-names/).
- Values the website doesn't have are filled in by the AI and shown in red.

## How it's hosted

| Part | Where | Secrets |
|---|---|---|
| Website (Vue) | GitHub Pages | none, it's public |
| API (password check + Gemini) | Cloudflare Worker (`worker/`, `server/api.js`) | `GEMINI_API_KEY`, `STAR_CARDS_PASSWORD` as Worker secrets |

The Gemini key and the password never go into the repo or the browser.

## Run locally

```sh
npm install
cp .env.example .env.local   # fill in GEMINI_API_KEY and STAR_CARDS_PASSWORD
npm run dev
```

## Deploy the API (Cloudflare Worker)

```sh
npx wrangler login
npx wrangler deploy
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put STAR_CARDS_PASSWORD
```

Then set the Worker URL as the repo variable `API_URL` (Settings → Secrets and variables → Actions → Variables) and re-run the "Deploy to GitHub Pages" workflow.

## Credits

Background: see `public/backgrounds/CREDITS.md`. Star name texts: IAU WGSN (CC BY).
