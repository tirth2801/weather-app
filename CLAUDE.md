# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A minimal Express server (`app.js`) that serves a single static form (`index.html`) and, on submit, calls the OpenWeatherMap current-weather API (`api.openweathermap.org/data/2.5/weather`) server-side and streams back an HTML fragment with the temperature, description, and icon for the requested city.

## Commands

- Run the server: `node app.js` (listens on port 3000, no dev/watch script configured)
- Install dependencies: `npm install`
- `npm test` is a stub and always fails — there is no test suite in this repo

## Architecture

- Everything lives in two files: `app.js` (server) and `index.html` (the only view, served as a static file via `res.sendFile`).
- `GET /` serves `index.html` unmodified.
- `POST /` reads `cityName` from the URL-encoded form body (via `body-parser`), builds an OpenWeatherMap request URL, and issues a raw `https.get` request rather than using a promise-based HTTP client.
- The response handler assumes the OpenWeatherMap JSON arrives in a single `data` event and parses it directly — there is no buffering/concatenation of chunks and no handling of multi-chunk or error responses.
- There is no templating engine; the weather result is built by concatenating raw HTML strings via repeated `res.write` calls.
- The OpenWeatherMap API key is currently hardcoded in `app.js` rather than read from an environment variable.
