const form = document.getElementById("weatherForm");
const cityInput = document.getElementById("cityInput");
const locationBtn = document.getElementById("locationBtn");
const unitToggle = document.getElementById("unitToggle");
const loadingEl = document.getElementById("loading");
const errorEl = document.getElementById("error");
const resultEl = document.getElementById("result");

const resultCity = document.getElementById("resultCity");
const resultIcon = document.getElementById("resultIcon");
const resultTemp = document.getElementById("resultTemp");
const resultDescription = document.getElementById("resultDescription");
const resultFeelsLike = document.getElementById("resultFeelsLike");
const resultHumidity = document.getElementById("resultHumidity");
const resultWind = document.getElementById("resultWind");

// OpenWeatherMap's own PNGs render their night variants as a near-black disc that
// reads as a broken image, so conditions are drawn locally instead. Keyed by the
// OWM icon code; the `d`/`n` suffix only matters for clear and lightly-clouded skies.
const SUN = '<circle cx="24" cy="24" r="9" fill="#f5a524"/><g stroke="#f5a524" stroke-width="2.5" stroke-linecap="round"><path d="M24 4v5M24 39v5M4 24h5M39 24h5M10 10l3.5 3.5M34.5 34.5L38 38M38 10l-3.5 3.5M13.5 34.5L10 38"/></g>';
const MOON =
  '<path d="M30 6a18 18 0 1 0 12 30A15 15 0 0 1 30 6z" fill="#f5a524"/><circle cx="35" cy="14" r="1.6" fill="#fff" opacity=".7"/>';
const CLOUD =
  '<path d="M14 38a8 8 0 0 1-.6-16 11 11 0 0 1 20.4-2.3A7.5 7.5 0 0 1 35 38z" fill="#9aa8b8"/>';
const SMALL_CLOUD =
  '<path d="M18 40a7 7 0 0 1-.5-14 9.5 9.5 0 0 1 17.7-2A6.5 6.5 0 0 1 36 40z" fill="#9aa8b8"/>';
const RAIN =
  '<g stroke="#4a90c4" stroke-width="2.5" stroke-linecap="round"><path d="M18 40l-2 5M25 40l-2 5M32 40l-2 5"/></g>';
const SNOW =
  '<g stroke="#7fb4d8" stroke-width="2.5" stroke-linecap="round"><path d="M17 42h4M19 40v4M28 42h4M30 40v4"/></g>';
const BOLT = '<path d="M26 30l-8 12h6l-2 8 10-13h-6l3-7z" fill="#f5a524"/>';

const ICONS = {
  "01d": SUN,
  "01n": MOON,
  "02d": '<g transform="translate(6 -4) scale(.72)">' + SUN + "</g>" + SMALL_CLOUD,
  "02n": '<g transform="translate(8 -2) scale(.6)">' + MOON + "</g>" + SMALL_CLOUD,
  "03d": CLOUD,
  "04d": '<path d="M30 16a9 9 0 0 1 8.8 11H22a9 9 0 0 1 8-11z" fill="#c2ccd8"/>' + SMALL_CLOUD,
  "09d": SMALL_CLOUD + RAIN,
  "10d": '<g transform="translate(9 -6) scale(.55)">' + SUN + "</g>" + SMALL_CLOUD + RAIN,
  "10n": '<g transform="translate(10 -4) scale(.5)">' + MOON + "</g>" + SMALL_CLOUD + RAIN,
  "11d": SMALL_CLOUD + BOLT,
  "13d": SMALL_CLOUD + SNOW,
  "50d":
    '<g stroke="#9aa8b8" stroke-width="3" stroke-linecap="round"><path d="M10 18h28M6 26h32M12 34h26"/></g>',
};

// Codes with no night-specific artwork fall back to the day drawing.
function iconMarkup(code) {
  const art = ICONS[code] || ICONS[String(code).slice(0, 2) + "d"];
  if (!art) return "";
  return '<svg viewBox="0 0 48 48" width="56" height="56" aria-hidden="true">' + art + "</svg>";
}

let lastWeather = null; // always stored in metric; converted for display
let unit = "metric";

// The unit toggle is hidden whenever no result is on screen, so toggling units
// can never re-render stale weather over a loading state or an error message.
function showLoading() {
  loadingEl.hidden = false;
  errorEl.hidden = true;
  resultEl.hidden = true;
  unitToggle.hidden = true;
}

function showError(message) {
  loadingEl.hidden = true;
  errorEl.hidden = false;
  errorEl.textContent = message;
  resultEl.hidden = true;
  unitToggle.hidden = true;
}

function celsiusToFahrenheit(celsius) {
  return Math.round((celsius * 9) / 5 + 32);
}

function render() {
  if (!lastWeather) return;

  const toDisplay = (celsiusValue) =>
    unit === "metric" ? celsiusValue : celsiusToFahrenheit(celsiusValue);
  const unitLabel = unit === "metric" ? "°C" : "°F";

  resultCity.textContent = lastWeather.country
    ? `${lastWeather.city}, ${lastWeather.country}`
    : lastWeather.city;
  resultTemp.textContent = `${toDisplay(lastWeather.temp)}${unitLabel}`;
  resultDescription.textContent = lastWeather.description;
  resultFeelsLike.textContent = `${toDisplay(lastWeather.feelsLike)}${unitLabel}`;
  resultHumidity.textContent = `${lastWeather.humidity}%`;
  resultWind.textContent =
    unit === "metric"
      ? `${lastWeather.windSpeed} m/s`
      : `${Math.round(lastWeather.windSpeed * 2.237)} mph`;

  resultIcon.innerHTML = iconMarkup(lastWeather.icon);
  resultIcon.setAttribute("aria-label", lastWeather.description);

  loadingEl.hidden = true;
  errorEl.hidden = true;
  resultEl.hidden = false;
  unitToggle.hidden = false;
}

async function fetchWeather(query) {
  showLoading();
  try {
    const response = await fetch(`/api/weather?${query}`);
    const data = await response.json();

    if (!response.ok) {
      showError(data.error || "Something went wrong. Please try again.");
      return;
    }

    lastWeather = data;
    render();
  } catch (err) {
    showError("Could not reach the server. Check your connection and try again.");
  }
}

form.addEventListener("submit", function (event) {
  event.preventDefault();
  const city = cityInput.value.trim();
  if (!city) {
    showError("Please enter a city name.");
    return;
  }
  fetchWeather(`city=${encodeURIComponent(city)}`);
});

locationBtn.addEventListener("click", function () {
  if (!navigator.geolocation) {
    showError("Geolocation is not supported by your browser.");
    return;
  }
  showLoading();
  navigator.geolocation.getCurrentPosition(
    function (position) {
      const { latitude, longitude } = position.coords;
      fetchWeather(`lat=${latitude}&lon=${longitude}`);
    },
    function () {
      showError("Could not get your location. Please allow location access or search by city.");
    }
  );
});

unitToggle.addEventListener("click", function (event) {
  const button = event.target.closest("button[data-unit]");
  if (!button) return;
  unit = button.dataset.unit;
  for (const btn of unitToggle.querySelectorAll("button")) {
    btn.classList.toggle("active", btn === button);
  }
  render();
});
