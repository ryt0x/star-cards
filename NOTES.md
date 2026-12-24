# Star Cards — Notes

## Card specs
- Size: 1000 × 1000 px (square)

## Name banner
- Shape: rectangle spanning the full card width (1000 px)
- Height: 117 px
- Position: top edge 52 px from the top of the card (spans y = 52 → 169)
- Color: orange
- Fill: opacity gradient, from barely transparent (nearly solid) to almost fully transparent
  - Direction: assumed left → right (not confirmed)
  - Opacity: 60% (left) → 10% (right)

## Name text
- Font: Calibri, color #62E1F1
- Bold (assumed), left-aligned 80 px from the left edge, vertically centered in the banner
- Font size: 64 px (only shrinks if a name is too long to fit the width)

## Info sections (under the name)
- Two parts: `Etymology:` then `Astrophysics:`
- Labels in cyan #62E1F1 (bold), user-entered content in white (regular), Calibri
- Justified: full lines stretch to both margins; the last line of each paragraph stays left-aligned
- Content wraps onto following lines; Enter makes a new line
- Auto-fit: if the text is too long, the font shrinks (from 30 px, min 14 px) so everything stays above y = 950
- White content text is 26 px, smaller than the 30 px labels
- Assumed (not specified): 30 px label font, 40 px line height, first line at y = 220, 75 px left margin, 80 px right margin, 30 px gap between sections

## Data table
- 2 columns × 8 rows, top edge 35 px below the last Astrophysics line
- Starts 78 px from the left; column 1 is 250 px wide, column 2 is 160 px; each row 53 px tall (table = 410 × 424 px)
- Rows (column 1): Constellation, Hipparcos Name, Apparent mag (V), Spectral type, Mass, Radius, Temperature, Distance
- Column 2: values entered by the user, horizontally centered in the cell
- All table text white and bold; assumed: 24 px Calibri, 8 px cell padding, thin white grid lines (60% opacity); values shrink to fit the cell
- The section text shrinks so sections + table always fit above y = 950

## Artwork
- public/wgsn/Picture1–8 are row icons. Picture9 is the logo, Picture10 the background and Picture11 the name banner.
- public/stars.png is an illustrated 4 × 2 atlas in O B A F / G K M Sun order. src/stars.js selects by spectral class, falls back to temperature and rotates by name.
- Both comparison disks use the same scale. The banner portrait is independent. Missing or invalid radius hides the Sun. Without a supported class or temperature, no disks are shown.
- The table ends by y = 835 for normal descriptions to reserve the footer.

## App
- Vue 3 + Vite, run with `npm run dev` → http://localhost:5173
- Card drawing logic lives in `src/card.js` (CARD spec object)

## Auto-fill (only input = star name)
- Type a star name (autocomplete list of ~685 names); when it matches, everything fills in automatically
- Table stats: scraped from https://exopla.net/star-names/database/naked-eye-catalog/ (joined by HIP number)
  - `npm run scrape` re-downloads both pages → `src/data/stars.json`
  - Formats: `HIP 27989`, radius `764 R☉`, distance `548 ly`, magnitude and spectral type as listed
  - Not available on the website: **Temperature** (no column) and **Mass** (column is corrupted — shows dates like "3036/11/08"), so those cells stay empty
- Etymology + Astrophysics text: Gemini API, from the IAU page's "Origin" text (https://exopla.net/star-names/modern-iau-star-names/) + the scraped stats
  - Runs in the Vite dev server (`server/gemini.js`, endpoint `POST /api/describe`), key stays out of the browser
  - Key goes in `.env.local` → `GEMINI_API_KEY=...`; optional `GEMINI_MODEL` (default `gemini-3.8-flash`, auto-falls back to the newest Flash model)
  - Style: WGSN info-card style (factual, encyclopedic), 20–30 words / max 180 characters per paragraph (2–3 lines on the card, like the originals)
- The filled text/table can still be tweaked under "Edit filled-in text and table"
- WGSN posts their info cards on Instagram @iau.star.names (cards are CC BY licensed)
- Missing table values (e.g. Mass, Temperature) are filled in by Gemini from its own knowledge and drawn in **red #FF4433** on the card, so it's clear they're not from the source website. Editing a red value by hand turns it back to white. If the AI doesn't know a value, the cell stays empty.

## Password
- The site asks for a password before anything loads (login page, then a cookie for 30 days)
- Password is set in `.env.local` → `STAR_CARDS_PASSWORD` (checked on the server, not in the browser code); the Gemini API also refuses calls without the login
