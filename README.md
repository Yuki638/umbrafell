# Umbrafell Observatory

**A booking site and app for a fictional dark-sky observatory, with the real sky above you, tonight.**

Live: https://yuki638.github.io/umbrafell/

Case study: [case/CASE-STUDY.md](case/CASE-STUDY.md)

Umbrafell does not exist. It is a Yuki Works concept, made to show what the studio builds. The sky does exist: every star, the Moon, the planets and the cloud forecast on the site are computed or fetched live.

## What's in it

- **Live sky (WebGL 2).** 9,096 stars from the Yale Bright Star Catalogue, drawn for your place and time with real colours and magnitudes, twinkling, extinction near the horizon, constellation figures, the Milky Way, the planets and a lit Moon. Drag, pinch, tap a star, scrub through tonight. Pick a city or opt in to your location.
- **Tonight.** Twilight, darkness, moonrise and moonset, the Moon's phase, the planets and the best targets, from Meeus' algorithms.
- **Seven nights.** The live Open-Meteo cloud forecast for the dark hours of each night, with the Moon alongside.
- **Booking.** Four session types; the next seven nights ranked for the session you pick by clear sky and the Moon; a validated form; a sky-chart ticket and an `.ics` calendar file. Seats and prices are sample data, and nothing is stored or sent.
- **Clear-sky alert.** A GitHub Action and an n8n workflow that email subscribers only when tonight has three clear dark hours in a row. Both are dry runs in this public demo. See [automation/README.md](automation/README.md).
- **Red-light mode,** like the red torches at a real star party, so the page keeps your night vision.

## Accuracy

Checked against JPL Horizons, the US Naval Observatory and astropy, and tested on every deploy (`npm test`). The Moon is within 11″ of Horizons from Umbrafell, the Sun within 8″, stars within 25″ of astropy, planets within a few arcminutes, and rise and set times within a minute of USNO. Details are on the [How it works](https://yuki638.github.io/umbrafell/how/) page.

## Stack

Astro (static), vanilla JavaScript, raw WebGL 2 and Canvas 2D, no UI framework. Node's test runner. GitHub Actions for deploys and the daily check; n8n for the alternative workflow.

```sh
npm install
npm run dev      # local site
npm test         # astronomy, pipeline, .ics and n8n tests
npm run build    # static site in dist/
npm run data     # rebuild public/data from the catalogue in data-src/
npm run n8n      # rebuild the n8n workflow JSON from src/lib/clearsky.js
npm run alert    # one dry-run clear-sky check
```

## Credits

Stars: Yale Bright Star Catalogue, 5th revised edition, via NASA HEASARC. Weather: [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Methods: J. Meeus, *Astronomical Algorithms*; E. M. Standish (JPL) planetary elements. Fonts: Instrument Serif, Inter Tight, JetBrains Mono (SIL OFL). The three photographs are AI-generated. Design references are in [REFERENCES.md](REFERENCES.md).

Design and build by [Yuki Works](https://yuki638.github.io/yuki-works/).
