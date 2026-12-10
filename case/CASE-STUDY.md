# Umbrafell: the real sky, tonight, for an observatory that doesn't exist

**Live:** https://yuki638.github.io/umbrafell/
**Repo:** https://github.com/Yuki638/umbrafell

A Yuki Works concept. Umbrafell is a fictional dark-sky observatory in the North Pennines. Its dome, sessions, prices and seats are invented and labelled as sample data, the three photographs are AI-generated, and the booking and alert forms send nothing. The sky is real: the stars, the Moon, the planets and the cloud forecast are computed or fetched live.

## Pitch

A stargazing site that opens on the real sky above you right now, then books you the clearest, darkest night of the week.

## The problem it solves

A night at an observatory depends on two things nobody controls: cloud and the Moon. Most stargazing sites still sell it with a stock photo of the Milky Way and a plain calendar, so people book a date, get overcast or a full Moon, and the night is wasted for both sides. Umbrafell puts the conditions into the sale: it shows what tonight's sky really holds, ranks the coming nights for the kind of session you want, and only emails subscribers when it's worth driving out.

## What was built

- **A live sky in WebGL 2, no 3D library.** 9,096 stars from the Yale Bright Star Catalogue, moved by proper motion, precessed to the date and drawn in a stereographic projection for the visitor's place and minute. Star colours come from each star's B−V index, brightness from its magnitude with extinction near the horizon, and the faintest visible star changes with twilight, moonlight and zoom. Stars twinkle (more near the horizon); planets shine steadily. Constellation figures, a procedural Milky Way with the Great Rift and the Coalsack, the planets, and a lit Moon in the right phase and orientation. Drag, pinch, use the keyboard, tap any star for a card, or go full screen.
- **Your place.** Umbrafell by default, a city picker, or the visitor's own location, asked for only when they choose it.
- **Tonight.** Twilight, darkness, moonrise and moonset, the Moon's phase, the planets and the best targets, plus a time slider that scrubs the sky from dusk to dawn.
- **Seven nights.** Open-Meteo's hourly low, mid and high cloud and chance of rain, counted only over each night's dark hours, with the Moon alongside.
- **Booking.** Four session types; the next seven nights ranked for the chosen session (moonlight costs a deep-sky night most of its points and helps a Moon-and-planets night); a validated form whose errors are announced; a guest stepper; and a confirmation ticket with a planisphere of that night's sky at the session start, plus an RFC 5545 `.ics` with the observatory's coordinates and a reminder three hours before. Seats and prices are sample data.
- **Clear-sky alert.** One rule (at least three clear, dark hours in a row) in one module, run in three places: on the site, in a daily GitHub Action that writes its verdict to the run summary, and in a ten-node n8n workflow whose Code node is a Vite library build of the same module. Both are dry runs in the public repo; the Action sends through Resend only when `ALERT_MODE=send` and an API key are set. The alerts page runs tonight's check live through an animated pipeline and shows the email it would send.
- **How it works.** The methods, an accuracy table, the data licences, and a plain list of what is real and what is made up.
- **Red-light mode**, like the torches at a star party, which turns the whole site deep red to keep night vision.
- **Reduced motion.** No twinkle, no drift, full dark adaptation at once; the pipeline steps without its travelling packet, and booking steps without smooth scrolling.

## Stack

Astro 7 (static output), vanilla JavaScript, raw WebGL 2 and Canvas 2D. Meeus' *Astronomical Algorithms* and JPL's planetary elements, written from scratch with no astronomy library. Open-Meteo for weather. Node's test runner (14 tests). GitHub Actions for the Pages deploy and the daily check; n8n for the alternative workflow; Resend as the optional mail sender. Fontsource: Instrument Serif, Inter Tight, JetBrains Mono.

## Three standout details

1. **Checked against the references astronomers use, on every deploy.** For Umbrafell at a fixed time, the Moon lands within 11″ of JPL Horizons (the full Moon is about 1,800″ across), the Sun within 8″, Jupiter and Saturn within a few arcminutes, bright stars within 25″ of astropy, and sunrise, sunset, moonrise and moonset within a minute of the US Naval Observatory. These comparisons are unit tests, so a regression fails the build.
2. **One rule, three runtimes.** The clear-sky check that ranks nights on the site is the same code the GitHub Action runs and the same code bundled into the n8n Code node, so the website, the email and the workflow can't disagree. The tests even execute the n8n Code node outside n8n against a synthetic forecast.
3. **The ticket is a star chart.** The confirmation draws the sky over Umbrafell at the start of your session (horizon ring, constellations, the Moon and planets where they will be), and the calendar file carries the coordinates and a reminder.

## Measured

Lighthouse mobile on the live URL (10 December 2026):

| Page | Performance | Accessibility | Best Practices | SEO |
|---|---|---|---|---|
| Home (live sky) | 95 | 100 | 100 | 100 |
| Book | 98 | 100 | 100 | 100 |
| Clear-sky alert | 99 | 100 | 100 | 100 |
| How it works | 100 | 100 | 100 | 100 |

Checked in Chrome on the live build at 1440 and 1600 px desktop and at 375 and 390 px phone, each with and without reduced motion: no console errors and no horizontal overflow on any page. The booking flow was run to the end (validation, ticket, `.ics` download) on desktop and on a 390 px phone with reduced motion.

One fix came out of measuring. The first mobile run gave the home page 67 for performance, with 4.9 s of blocking time. The sky's shaders were compiled with synchronous status checks, which on Windows wait for the D3D compiler. They now link in parallel (`KHR_parallel_shader_compile`), and the sky waits for the driver before its first frame; blocking time dropped to about 0.1 s.

## Files

- `cover.jpg`: the live sky hero, 1600×1000.
- `01-live-sky-desktop.jpg`: full-screen sky with a star card.
- `02-booking-nights-desktop.jpg`: nights ranked for a deep-sky session.
- `03-ticket-desktop.jpg`: the confirmation ticket and its star chart.
- `04-clear-sky-alert-desktop.jpg`: the alert pipeline after a live run.
- `05-phone-sky.jpg`: 390 px phone: live sky, tonight, and the forecast in red-light mode.
- `06-phone-booking-alerts.jpg`: 390 px phone: ranked nights, ticket, alert pipeline.
- `loop.mp4` and `loop.jpg`: a 14 s loop scrubbing tonight's sky from dusk to dawn and back.

All captured from the live site in headless Chrome on 10 December 2026, so the sky, Moon and forecast show that night's real conditions.
