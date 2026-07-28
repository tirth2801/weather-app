require("dotenv").config();

const path = require("path");
const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");

const API_KEY = process.env.OPENWEATHER_API_KEY;
const PORT = process.env.PORT || 3000;

if (!API_KEY) {
  console.error(
    "Missing OPENWEATHER_API_KEY. Copy .env.example to .env and add your OpenWeatherMap API key."
  );
  process.exit(1);
}

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        imgSrc: ["'self'", "https://openweathermap.org"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        connectSrc: ["'self'"],
      },
    },
  })
);

app.use(express.static(path.join(__dirname, "public")));

const weatherLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests. Please try again in a few minutes." },
});

app.get("/api/weather", weatherLimiter, async function (req, res) {
  const { city, lat, lon } = req.query;

  const params = new URLSearchParams({
    appid: API_KEY,
    units: "metric",
  });

  if (city) {
    const trimmed = String(city).trim().slice(0, 100);
    if (!trimmed) {
      return res.status(400).json({ error: "City name cannot be empty." });
    }
    params.set("q", trimmed);
  } else if (lat !== undefined && lon !== undefined) {
    const latNum = Number(lat);
    const lonNum = Number(lon);
    const validLat = Number.isFinite(latNum) && latNum >= -90 && latNum <= 90;
    const validLon = Number.isFinite(lonNum) && lonNum >= -180 && lonNum <= 180;
    if (!validLat || !validLon) {
      return res.status(400).json({ error: "Invalid coordinates." });
    }
    params.set("lat", String(latNum));
    params.set("lon", String(lonNum));
  } else {
    return res.status(400).json({ error: "Provide a city name or coordinates." });
  }

  try {
    const apiResponse = await fetch(
      `https://api.openweathermap.org/data/2.5/weather?${params.toString()}`
    );
    const data = await apiResponse.json();

    if (!apiResponse.ok) {
      const status = apiResponse.status === 404 ? 404 : 502;
      return res.status(status).json({
        error: status === 404 ? "City not found." : "Weather service error.",
      });
    }

    res.json({
      city: data.name,
      country: data.sys && data.sys.country ? data.sys.country : "",
      temp: Math.round(data.main.temp),
      feelsLike: Math.round(data.main.feels_like),
      humidity: data.main.humidity,
      windSpeed: data.wind ? data.wind.speed : 0,
      description: data.weather[0].description,
      icon: data.weather[0].icon,
    });
  } catch (err) {
    console.error("Weather fetch failed:", err.message);
    res.status(502).json({ error: "Could not reach the weather service." });
  }
});

app.listen(PORT, function () {
  console.log(`Weather app running at http://localhost:${PORT}`);
});
