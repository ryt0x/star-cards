# Star Cards

Make 1000 × 1000 star info cards: type a star name, everything else fills in.

- Table stats are scraped from the [exopla.net naked-eye catalog](https://exopla.net/star-names/database/naked-eye-catalog/) (`npm run scrape` → `src/data/stars.json`).
- Etymology / Astrophysics text is written by Gemini from the [IAU Catalog of Star Names](https://exopla.net/star-names/modern-iau-star-names/).
- Values the website doesn't have are filled in by the AI and shown in red.

## Catalog updates

The Vite server refreshes src/data/stars.json when it is 24 hours old, including at startup. Failed refreshes keep the last snapshot and retry after an hour. Run npm run scrape for an immediate update. Unknown names trigger an authenticated Exopla lookup after a short pause or on Enter. Live matches use the names table until the next full statistics refresh.

After deployment, the Pages workflow rebuilds daily at 03:17 UTC and on pushes to main. The Worker reads the published catalog with a one-hour cache and falls back to bundled data if Pages is unavailable. Deploy the Worker as well as Pages to enable live lookup online.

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

## Astrophysics fallbacks

Live sourced discoveries take priority. For a new caption, the app also checks curated WGSN descriptions, individual references, planet records, historical comparisons and catalog measurements. Regenerating with an existing draft preserves it when live research fails. Select the sources above the card to check a caption before export.

The offline planet snapshot in server/planet-orbits.json uses the NASA Exoplanet Archive [Planetary Systems Composite Parameters](https://exoplanetarchive.ipac.caltech.edu/docs/TAP/usingTAP.html) table. To refresh, select hostname, pl_name, pl_orbper, discoverymethod and pl_orbperlim from pscomppars, keep exact matches to catalog designations and sort by planet name. Orbital periods are in days. The [WGSN catalog](https://exopla.net/star-names/database/naked-eye-catalog/) gives luminosity in solar units and distance in light-years. Run `node --test server/research.test.js` to check offline coverage.
