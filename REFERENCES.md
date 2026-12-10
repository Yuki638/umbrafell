# References

Looked at on 10 December 2026, before any design work. Ideas taken, nothing copied: no layouts, code, images or text from these sites are used in Umbrafell.

## 1. Stellarium Web — https://stellarium-web.org/
The benchmark for a correct sky in a browser.
- The sky *is* the interface: a full-bleed canvas with a thin search bar on top and one row of small icon toggles (lines, atmosphere, landscape, grids) at the bottom. Nothing competes with the stars.
- A real landscape silhouette and atmosphere at the horizon make it feel like standing somewhere, not looking at a chart.
- Only a handful of labels (planets and the brightest stars), so the sky stays clean; a "Real time" pill brings you back to now.
- Taken: sky-first hero, minimal toggles, a horizon you stand on, sparse labels, a "back to now" control.

## 2. Space Trash Signs (Awwwards SOTD, 21 Jul 2024) — https://spacetrashsigns.org
A data story told with constellations.
- Real data (satellites and debris) rendered as thousands of particles; the data is the visual.
- A strict two-colour palette (black, white) with one warm accent on the progress bar keeps it calm and premium.
- A narrated intro with a progress bar and an always-visible "Skip intro".
- Taken: data as the hero image, a restrained palette with one accent, an intro that can be skipped (ours is a dark-adaptation ramp that respects reduced motion).

## 3. The Rarest Stars Shine Brightest (Awwwards SOTD, 18 Jan 2025) — https://brighteststars.org/en/explore/
Proof that a starfield can carry a brand.
- A characterful display serif set large against black, with a monospaced typewriter line underneath: two type voices, clearly separated (story vs. machine).
- A faint grid behind the stars hints at an instrument or chart.
- Taken: pairing an expressive serif with a mono "instrument" voice for coordinates and data.

## 4. NASA Eyes on the Solar System — https://eyes.nasa.gov/apps/solar-system/
Real-time ephemerides with a timeline.
- Everything is computed for the real date, and time itself is a control you can scrub.
- Labels are small spaced capitals with a thin ring marker, so they read as annotations on top of the scene rather than UI.
- Upcoming events are cards below the 3D view, so the "what's happening" story sits next to the live model.
- Taken: time as a first-class control (our night ribbon), thin ring markers with spaced-caps labels, live data cards under the live view.

## 5. Kielder Observatory — https://kielderobservatory.org/ (the business problem, not a style reference)
A real, well-known public observatory, looked at to understand the business.
- The site is ticket-led: "Book Now" everywhere, events sold weeks ahead.
- Nothing on the booking path tells a visitor whether the night they are buying is likely to be clear, or how bright the Moon will be — the two things that decide whether they see anything.
- Taken: the problem Umbrafell solves — rank nights by forecast cloud and Moon before people pay, and tell subscribers on the afternoon a clear night is coming.

## Data and method sources (not design references)
- Yale Bright Star Catalogue, 5th revised ed. (Hoffleit & Warren), the BSC5P table from NASA HEASARC, listed on data.gov under the U.S. Government Works licence.
- Jean Meeus, *Astronomical Algorithms* (2nd ed.): sidereal time (ch. 12), precession (ch. 21), Sun (ch. 25), Moon (ch. 47), Moon illumination (ch. 48).
- E. M. Standish, *Keplerian Elements for Approximate Positions of the Major Planets* (JPL), valid 1800–2050.
- Open-Meteo forecast API (free, no key, CC BY 4.0 data).
