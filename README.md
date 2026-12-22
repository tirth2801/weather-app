# Weather App

A clean, responsive weather lookup app built with Node.js/Express and the OpenWeatherMap API. Search any city, or use your current location, to get live temperature, conditions, humidity, and wind — with a °C/°F toggle.

## Demo

<p align="center">
  <img src="docs/screenshots/demo.gif" alt="Searching for London and Mumbai, toggling °C/°F, and an unknown-city error" width="420" />
</p>

| Celsius | Fahrenheit | Error state |
| :---: | :---: | :---: |
| <img src="docs/screenshots/result-celsius.png" alt="London weather in Celsius" width="260" /> | <img src="docs/screenshots/result-fahrenheit.png" alt="London weather in Fahrenheit" width="260" /> | <img src="docs/screenshots/error.png" alt="City not found error" width="260" /> |

## Features

- City search or one-click "use my location" (browser geolocation)
- Live conditions: temperature, feels-like, humidity, wind speed, and icon
- °C / °F toggle with no extra network request
- API key kept server-side only — never exposed to the browser
- Rate-limited API route and hardened HTTP headers ([Helmet](https://helmetjs.github.io/))
- Responsive UI with loading and error states

## Tech stack

- Node.js, Express
- Vanilla HTML/CSS/JavaScript — no framework, no build step
- [OpenWeatherMap](https://openweathermap.org/api) Current Weather Data API

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Get a free API key from [OpenWeatherMap](https://home.openweathermap.org/users/sign_up), then copy the example env file:

   ```bash
   cp .env.example .env
   ```

   and fill in your key in `.env`:

   ```
   OPENWEATHER_API_KEY=your_key_here
   ```

3. Start the dev server (auto-restarts on file changes):

   ```bash
   npm run dev
   ```

   or run it without auto-reload:

   ```bash
   npm start
   ```

4. Open [http://localhost:3000](http://localhost:3000).

## Project structure

```
app.js              Express server and the /api/weather endpoint
public/
  index.html        Markup
  style.css         Styling
  script.js         Client-side fetch, rendering, and unit-toggle logic
docs/
  screenshots/      README demo GIF and screenshots
  specs/            Implementation specs for planned features
```
