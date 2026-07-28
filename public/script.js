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

const ICON_PATTERN = /^[0-9a-z]{2,4}$/;

let lastWeather = null; // always stored in metric; converted for display
let unit = "metric";

function showLoading() {
  loadingEl.hidden = false;
  errorEl.hidden = true;
  resultEl.hidden = true;
}

function showError(message) {
  loadingEl.hidden = true;
  errorEl.hidden = false;
  errorEl.textContent = message;
  resultEl.hidden = true;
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

  if (ICON_PATTERN.test(lastWeather.icon)) {
    resultIcon.src = `https://openweathermap.org/img/wn/${lastWeather.icon}@2x.png`;
    resultIcon.alt = lastWeather.description;
  } else {
    resultIcon.removeAttribute("src");
    resultIcon.alt = "";
  }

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
