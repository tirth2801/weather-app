# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A small weather lookup app. An Express server (`app.js`) serves a static vanilla HTML/CSS/JS frontend from `public/` and exposes one JSON endpoint, `GET /api/weather`, which calls the OpenWeatherMap current-weather API (`api.openweathermap.org/data/2.5/weather`) server-side so the API key never reaches the browser.

## Commands

- Install dependencies: `npm install`
- Configure: `cp .env.example .env`, then set `OPENWEATHER_API_KEY` (and optionally `PORT`, default 3000)
- Run: `npm start` (`node app.js`)
- Dev with auto-reload: `npm run dev` (`nodemon app.js`)
- `npm test` is a stub and always fails — there is no test suite yet

## Architecture

- `app.js` — loads `.env` via `dotenv`, exits with an error at startup if `OPENWEATHER_API_KEY` is missing, applies `helmet` with a strict CSP (`default-src`, `script-src`, `style-src`, `connect-src` all `'self'`; `img-src 'self' data:`), serves `public/` with `express.static`, and calls `app.listen()` at module scope.
- `GET /api/weather` — rate-limited with `express-rate-limit` (60 requests / 15 min). Accepts `?city=` (trimmed, max 100 chars) or `?lat=&lon=` (range-validated). Calls OpenWeatherMap with the global `fetch` and `units: "metric"`.
  - Success: `{city, country, temp, feelsLike, humidity, windSpeed, description, icon}` — `temp`/`feelsLike` are rounded Celsius integers, `windSpeed` is m/s, `icon` is the OpenWeatherMap icon code (e.g. `01d`).
  - Errors are always `{error: "..."}`: 400 for bad input, 404 for unknown city, 502 for upstream failures, 429 from the rate limiter.
- `public/index.html` — static markup; every result node (`#resultCity`, `#resultIcon`, `#resultTemp`, `#resultDescription`, `#resultFeelsLike`, `#resultHumidity`, `#resultWind`) is pre-created and filled in by JS.
- `public/script.js` — plain script, no modules or build step. Fetches `/api/weather` for city search or browser geolocation. State is `lastWeather` (always metric) and `unit`; the °C/°F toggle re-renders from `lastWeather` without refetching. Text is set with `textContent`. Weather icons are inline SVG drawn locally from a fixed lookup table keyed by icon code (OpenWeatherMap's own PNGs render poorly at night) — this is the only `innerHTML` use.
- `public/style.css` — warm palette defined as CSS custom properties in `:root` (accent `#e4572e`), `fadeIn`/`spin` keyframes, one media query at 420px. A global `[hidden] { display: none !important; }` rule keeps hidden elements hidden despite class-level `display` rules.

## Conventions

- Keep the API key server-side. Never add third-party hosts to the CSP's `connect-src`; new browser traffic should go through same-origin routes.
- Set API, user, and (future) LLM text with `textContent`, never `innerHTML`.
- No bundler, framework, or ES modules in `public/`.
- Metric is canonical in state and in the API; unit conversion is display-only.

## Other files

- `docs/specs/` — implementation specs for planned work: `01-temperature-forecasting.md` (Python ML forecasting sidecar) and `02-fireworks-narration.md` (LLM forecast narration). Neither is started.
- `docs/screenshots/` — demo GIF and screenshots embedded in `README.md`.
