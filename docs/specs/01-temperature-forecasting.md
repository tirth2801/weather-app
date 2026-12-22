# Spec 01 — Temperature Forecasting Pipeline

**Status:** Not started
**Depends on:** nothing
**Blocks:** [Spec 02 — Fireworks Narration](./02-fireworks-narration.md)

---

## Goal

Predict **`temperature_2m` in °C at time T+24h, for an arbitrary lat/lon, using only data observed at or before T** — then serve that prediction back into the existing weather app through a Python FastAPI sidecar.

Build a complete DS pipeline: data acquisition → EDA → baselines → feature engineering → time-series-correct validation → model training → evaluation → deployment.

## How to work with this spec

**This is a learning project.** The repo owner is new to ML/DS and the point is for them to learn data science, not to receive a finished pipeline. That changes how you should work:

- The **notebooks are the learning artifact**. Prefer scaffolding them (structure, prompts, the first few cells) and explaining concepts over generating finished analyses to be read passively. Ask before writing a notebook end-to-end.
- The **library code** (`weather_ml/`), tests, and integration plumbing are fair game to implement directly — that's infrastructure, not the lesson.
- When a result comes in, help interpret it honestly. The most valuable moments here are the disappointing ones (see "Managing expectations" below).

Work through the checkpoints in order. Each leaves the repo in a working state.

---

## Current repo state

Node/Express app, CommonJS, **no Python, no persistence, no tests, no build step**.

- **`app.js`** (103 lines) — helmet with a strict CSP (`defaultSrc`/`scriptSrc`/`styleSrc`/`connectSrc` all `'self'`; `imgSrc` is `'self'` plus `data:`), `express.static("public")`, and one route: `GET /api/weather` with a rate limiter (15min/60). Accepts `?city=` or `?lat=&lon=`, calls OpenWeatherMap with global `fetch`, hardcoded `units: "metric"`. Calls `app.listen()` at module scope and `process.exit(1)` at import time if `OPENWEATHER_API_KEY` is missing.
  - Success JSON: `{city, country, temp, feelsLike, humidity, windSpeed, description, icon}` — temp/feelsLike are **Celsius integers**, windSpeed **m/s**.
  - Errors uniformly `{error: "..."}` at 400/404/502/429.
- **`public/index.html`** — static, no templating. `#result` contains `#resultCity`, `#resultIcon`, `#resultTemp`, `#resultDescription`, and a `.details` grid.
- **`public/script.js`** — plain script, no modules. State is exactly `let lastWeather = null` (always metric) and `let unit = "metric"`. Renders by mutating `textContent` on pre-existing nodes. The one `innerHTML` use is `#resultIcon`, which gets inline SVG from a fixed lookup table keyed by the OWM icon code (OWM's own icon PNGs render poorly at night) — never API or user text. `render()` takes no args and reads module state. The unit toggle re-renders without refetching. No `AbortController`, no request dedup.
- **`public/style.css`** — hand-written. Warm palette defined as CSS custom properties on `:root` (accent `#e4572e`), `fadeIn` + `spin` keyframes, a global `[hidden] { display: none !important; }` override, one media query at 420px.
- **`package.json`** — CommonJS, no `engines`. `test` is the always-failing stub.
- **`.gitignore`** — only `node_modules/` and `.env`.

## Verified external facts

Confirmed by live request, not memory:

- **Open-Meteo archive** — `https://archive-api.open-meteo.com/v1/archive`. ERA5 reanalysis, 1940→present, hourly, **no API key**, ~5-day lag. Response is `{latitude, longitude, elevation, hourly_units, hourly}` where `hourly` is **parallel arrays** keyed by variable, `time` as `"2024-01-01T00:00"`.
- **Open-Meteo forecast** — `https://api.open-meteo.com/v1/forecast`, supports `past_days` (0–92) and `forecast_days` (≤16). Same shape. **This is the serve-time source.**
- **Open-Meteo geocoding** — `https://geocoding-api.open-meteo.com/v1/search?name=&count=`.
- **Free-tier limits** — 600/min, 5k/hour, 10k/day. **A request spanning >2 weeks or >10 variables bills as multiple calls.** 11 years × 10 cities ≈ 2,800 billed calls: fine once, fatal if a notebook cell re-fetches on every run.
- **Why not OpenWeatherMap for history:** their History API is paid. Open-Meteo is free and better suited.
- **This machine:** `python3` is **3.14.2** — too new, the scientific stack lags new CPython releases and you'll hit source builds and compiler errors. `uv 0.11.32` is at `~/.local/bin/uv` and will fetch 3.12 for you. Node is **v25.2.1** (global `fetch`, `AbortSignal.timeout`, `node:test` all available). No Jupyter installed yet.

## Hard constraints

Do not break these. They're the existing architecture's load-bearing decisions:

1. **The weather app must work with Python entirely uninstalled.** The ML layer is an optional enhancement. Re-test this at every checkpoint, not just at the end.
2. **CSP stays untouched.** All new browser traffic is same-origin. Never add a host to `connectSrc` — if you feel the need to, a secret-bearing call has moved to the client, which is the bug.
3. **No `innerHTML` for data.** Nodes are pre-created in `index.html`; anything that comes from the API, the user, or a model is set with `textContent`. The only exception is the built-in weather-icon SVG in `script.js`, which comes from a fixed lookup table.
4. **No build step, no bundler, no ES modules in `public/`.** Plain scripts.
5. **Metric is canonical** in both state and API. Unit conversion is display-only.
6. **`weather_ml.features.make_features` is the only place features are built.** Never reimplement it in the API.

---

## Managing expectations

Read this before the first score comes in.

**Persistence ("tomorrow = today at the same hour") is embarrassingly strong at exactly 24h**, because temperature is dominated by the diurnal cycle. It scores ~2.3 °C MAE from one line of code with zero parameters. When gradient boosting reaches ~1.9, that is a **19% improvement** — report it that way, never as "MAE 1.9!".

**You are competing against physics simulators.** ECMWF gets ~1.0–1.5 °C at 24h using a global atmospheric state and a supercomputer. You have one grid point and a laptop. **The goal is not to beat ECMWF.** It's to beat persistence and climatology by a defensible margin and understand exactly where you fail.

**Autocorrelation inflates apparent sample size.** 87,600 hourly rows per city are not 87,600 independent observations — consecutive rows are ~99% correlated. Effective sample size is closer to the number of distinct weather events. This is why naive cross-validation produces absurdly optimistic scores.

**Mean MAE hides everything that matters.** Expect ~1 °C error on 90% of hours (steady conditions) and ~6 °C during frontal passage. The error analysis in notebook 08 exists for this reason.

**A model that doesn't beat persistence is worse than useless** — it costs a training pipeline, a service, and a deploy to be worse than `return today_temp`. Most of the value in this project is learning to ask *"compared to what?"* before *"how good is it?"*

---

## Design decisions

### One global model, not per-city models

The app lets users type **any** city, so a per-city model can't serve Reykjavík if Reykjavík wasn't in training. The model gets `latitude`, `longitude`, `elevation` and lagged observations — all computable for any coordinate — and deliberately **no categorical city ID**.

This gives **two evaluation axes**:

- **Held-out time** (primary) — train ≤2022, validate 2023, test 2024+.
- **Held-out city** (generalization) — train on 8 cities, test on Reykjavík + Singapore, which were never seen. This measures what actually happens when a user searches an untrained city. Expect it to be meaningfully worse. **This is the real product number** and belongs in the README.

### Graceful degradation as `200 {available: false}`

On any sidecar failure, `/api/forecast` responds **200** with `{"available": false, "reason": "..."}` — not an error status. The existing client does `if (!response.ok) showError(...)`, which paints a red banner, and a red banner because an *optional* enhancement is offline is worse than no forecast at all.

`reason` is a coarse enum (`"disabled" | "unavailable" | "timeout" | "no_model"`) for debugging, never surfaced to users. Log the real error server-side.

The purist objection ("failures shouldn't be 200") is wrong here: from the client's perspective this is a successful answer to "is a forecast available?" and the answer is no.

---

## Layout

The entire Python world lives in `ml/`, self-contained. One venv, one import root. The only coupling between Node and Python is an HTTP call and two env vars.

```
weather-app/
├── app.js                 # MODIFIED: exports app, no listen()
├── server.js              # NEW: reads env, fails fast, listens
├── lib/coords.js          # NEW: shared lat/lon validation
├── test/                  # NEW: node:test + supertest
├── public/                # all three files modified
└── ml/
    ├── .python-version    # "3.12"
    ├── requirements.txt   # + requirements-dev.txt, pyproject.toml
    ├── weather_ml/        # THE importable library — single source of truth
    │   ├── config.py      # CITIES, HOURLY_VARIABLES, HORIZON_HOURS
    │   ├── fetch.py  dataset.py  features.py
    │   ├── baselines.py  splits.py  evaluate.py
    │   └── api/           # main.py, schemas.py, predictor.py
    ├── scripts/           # fetch_data.py, build_dataset.py, train.py
    ├── notebooks/         # 01..08
    ├── data/              # raw/ + processed/ gitignored; manifest.json + sample.csv tracked
    ├── models/            # TRACKED — artifacts are a few MB
    └── tests/
```

**Why `weather_ml/` is a package and not notebook cells:** the FastAPI service and the notebooks must build features with *the same code*. If `make_features` exists twice they will drift, and you'll ship a model that gets different inputs in production than in training — the most common way real ML systems fail silently. Notebooks import from it with `%load_ext autoreload` / `%autoreload 2`.

**Setup:**
```bash
cd ml && uv venv --python 3.12 .venv
uv pip install -r requirements.txt -r requirements-dev.txt
```

Pinned: `numpy==2.1.3`, `pandas==2.2.3`, `pyarrow==18.1.0`, **`scikit-learn==1.5.2`**, `joblib`, `httpx`, `fastapi`, `uvicorn[standard]`, `pydantic`, `python-dotenv`, `cachetools`. Dev: `jupyterlab`, `matplotlib`, `seaborn`, `pytest`, `respx`, `ruff`, `nbstripout`.

> **Pin scikit-learn exactly.** A joblib artifact isn't guaranteed loadable across sklearn minor versions — unpinned means a model that loads today and throws `AttributeError` in three months. Metadata records the training version; the API warns loudly on mismatch rather than crashing.

`.gitignore` additions: `ml/.venv/`, `__pycache__/`, `*.py[cod]`, `.ipynb_checkpoints/`, `.pytest_cache/`, `.ruff_cache/`, `ml/data/raw/`, `ml/data/processed/`. Note `ml/models/` is **not** ignored.

---

## Checkpoints

### CP0 — Node refactor (no Python yet) · ~1h

`app.js` calls `app.listen()` at module scope and `process.exit(1)` at import time, so it can't be imported into a test. This is a **prerequisite, not optional cleanup**.

- [ ] Split `app.js` (builds and **exports** the app; no `listen`, no `process.exit`) from new `server.js` (reads env, fails fast on missing `OPENWEATHER_API_KEY`, listens).
- [ ] Update `package.json`: `"main": "server.js"`, `"start": "node server.js"`, `"dev:web": "nodemon server.js"`.
- [ ] Extract `lib/coords.js` → `parseCoords(lat, lon) -> {lat, lon} | null` from the validation currently inlined in `/api/weather`. Two copies of a validator is two chances to diverge.
- [ ] Add `lat`/`lon` to the `/api/weather` success response from OWM's `coord` object. **Necessary** because city search goes name → OWM → temperature with coordinates never surfacing, and `/api/forecast` needs them. Purely additive — the existing client ignores unknown keys.
- [ ] Add `node:test` + `supertest` (the only new devDependency; Jest is a heavy install and config surface for five tests). Replace the failing `test` stub with `node --test test/`.
- [ ] Tests: `parseCoords` boundaries (±90, ±180, `NaN`, `""`, `"abc"`); `/api/weather` 400s on missing params. Stub `globalThis.fetch` — no network in tests.

**Acceptance:** `npm test` passes. `npm start` serves the app exactly as before.

### CP1 — Data acquisition · ~2h

- [ ] `uv venv --python 3.12`, requirements, `pyproject.toml`, `weather_ml` package skeleton.
- [ ] `weather_ml/config.py` — `HORIZON_HOURS = 24`, `TARGET = "temperature_2m"`, `START_DATE = "2015-01-01"`, and:
  - **Exactly 9 hourly variables** (stay under the 10-variable billing threshold): `temperature_2m`, `relative_humidity_2m`, `dew_point_2m`, `pressure_msl`, `precipitation`, `cloud_cover`, `wind_speed_10m`, `wind_direction_10m`, `shortwave_radiation`.
  - **10 cities** chosen for climate diversity: London, New York, Tokyo, Sydney, Mumbai, São Paulo, Nairobi, Phoenix, Reykjavík, Singapore. The last two are the natural held-out pair — maximally different from the rest.
- [ ] `scripts/fetch_data.py` → raw JSON per city in `ml/data/raw/`. **Skips the fetch if the file already exists** unless `--force` — this is the quota guard. Chunks year-by-year with a small sleep, retries on 429 with backoff, prints a billed-call estimate before starting.
- [ ] `scripts/build_dataset.py` → tidy long DataFrame, one row per `(city_slug, time_utc)` → `ml/data/processed/hourly.parquet`.
- [ ] Emit `ml/data/manifest.json` (**tracked**) — cities, date range, variables, per-city row/NaN counts, parquet SHA-256, endpoint params. This is the provenance record: when a notebook number doesn't reproduce in six months, the manifest says whether the data changed.
- [ ] Emit `ml/data/sample.csv` (first 1,000 rows, **tracked**) so the repo has something a human can open.

> **Start with 3 cities** (`--cities london,tokyo,phoenix`). Get the pipeline end-to-end on a small dataset, then expand at CP4. Nothing kills a learning project faster than a 20-minute fetch between iterations.

**Three things that silently corrupt everything if missed:**

- **Force `wind_speed_unit=ms`.** Open-Meteo defaults to km/h; OWM and the UI use m/s. Otherwise there are two incompatible unit systems in one app.
- **Always request `timezone=UTC`**, store tz-aware UTC, derive local-hour features via `.dt.tz_convert()`. Mixing naive and aware datetimes either raises confusingly or silently misaligns.
- **Reindex to a complete hourly grid and assert it.** `df.shift(24)` means 24 **rows**, not 24 **hours**. One missing hour silently corrupts every lag downstream — no error, no warning. Reindex onto `pd.date_range(start, end, freq="h", tz="UTC")`, then assert every diff equals 1h. Log how many hours were NaN-filled.

**Parquet over CSV** because it preserves dtypes and tz-awareness (CSV round-trips timestamps to strings and you *will* forget to re-parse) and is ~10× smaller.

**Committed to git: the recipe, not the data.** `raw/` and `processed/` are ignored; `manifest.json`, `sample.csv`, and the scripts are tracked. Two commands regenerate everything. Committing 40 MB of derived data is how repos become 2 GB.

**Acceptance:** `pd.read_parquet("ml/data/processed/hourly.parquet")` loads; row count matches `manifest.json`; no missing hours.

### CP2 — EDA and baselines · ~3h

- [ ] **Notebook 01** `01_first_look.ipynb` — pandas orientation: `read_parquet`, `.info()`, `.describe()`, dtypes, DatetimeIndex, `.loc` vs `.iloc`, tidy/long format, `groupby`. Concept: one row = one (city, hour) observation.
- [ ] **Notebook 02** `02_eda.ipynb` — **EDA before any modeling.** One city's full series; zoom to one week (see the diurnal cycle); zoom to one year (the annual cycle); overlay all cities' monthly means (**Sydney is inverted** — your model must handle hemispheres). Autocorrelation plot: the spikes at 24h and 168h *are your feature list telling you what it should be*. Correlation heatmap. Missing-hour audit.
- [ ] `weather_ml/baselines.py`:
  - `persistence(df, horizon_hours=24)` → `ŷ(t+24) = y(t)`. Zero parameters, zero training.
  - `climatology(train_df, predict_df)` → mean by (city, day-of-year, hour), **fit on training years only**, smoothed over a ±7-day day-of-year window.
  - Both take a DataFrame and return a Series — identical interface to `model.predict`, so they slot into the same evaluator.
- [ ] **Notebook 03** `03_target_and_baselines.ipynb` — define `y`, score both baselines on the held-out final year, produce the first row of the results table.

> Two easy mistakes: climatology fit over the *whole* dataset leaks test-year temperatures into their own prediction. And without ±7-day smoothing each (day-of-year, hour) cell has only ~11 samples and is mostly noise, so it looks worse than it should and you draw the wrong conclusion.

**Acceptance:** you can say "persistence MAE = 2.31 °C, climatology = 3.87 °C on 2024." **Nothing has been learned yet — understanding why that's fine is the checkpoint.**

### CP3 — Features, leakage, and validation · ~4h

**Write the leakage tests in this checkpoint, before training anything.**

- [ ] `weather_ml/features.py`, one public function:
  ```python
  def make_features(df, *, horizon_hours=24, include_target=True) -> pd.DataFrame:
      """df sorted by (city_slug, time_utc) on a complete hourly grid.
      Every returned feature uses ONLY rows with time <= t."""
  ```
  - **Lags** of temperature at `[1,2,3,6,12,24,48,72,168]`h; of pressure/humidity/dew point/cloud/wind at `[1,6,24]`h.
  - **Deltas**: `temp_t - temp_{t-24}`; `pressure_t - pressure_{t-3}` (pressure tendency — the most physically informative feature; falling pressure means weather is coming).
  - **Rolling** mean/std/min/max of temp over 6/24/72/168h as `.shift(1).rolling(w)`.
  - **Cyclical time**: `sin/cos(2π·hour_local/24)`, `sin/cos(2π·day_of_year/365.25)`. Cyclical because `hour=23` and `hour=0` are adjacent in reality but maximally distant as integers.
  - **Static geo**: `latitude`, `longitude`, `elevation`, `abs(latitude)`. No city ID.
  - **Climatological prior as a feature** — training-set mean for (rounded lat/lon cell, day-of-year, hour), so the model spends capacity on the deviation rather than rediscovering seasons.
  - Target: `df.groupby("city_slug")[TARGET].shift(-horizon_hours)`, dropping the last 24 rows per city.

**The one rule — write it on a sticky note:**

> **Every feature value at row `t` must be computable from information timestamped ≤ `t`.**

Five concrete ways it gets broken:

1. **Rolling windows including the present** — always `.shift(1).rolling(w)` so the meaning is unambiguous: "the 24h before now."
2. **Using tomorrow's other variables** — the seductive one. "Humidity is really predictive of temperature!" Yes, *tomorrow's* humidity, which you will not have.
3. **Fitting scalers/imputers/climatology on the full dataset before splitting** — `StandardScaler().fit(X_all)` leaks test mean and variance into training. Use `Pipeline` and fit inside each fold; compute climatology from **training years only**.
4. **`shift` across city boundaries** — on a concatenated frame, a bare `df.shift(24)` at Tokyo's first row pulls Sydney's last 24 hours. Always `sort_values([...])` then `groupby("city_slug").shift()`. Silently wrong, not an error.
5. **Selecting features or tuning on the test set** — every peek is a hyperparameter you fit by hand.

- [ ] `ml/tests/test_features.py::test_no_future_leakage` — build a synthetic 2-city frame, snapshot `make_features(df)`, **overwrite every row after index `k` with `999.0`**, recompute, assert rows `0..k` are bitwise identical. If any feature reads the future, this fails.
- [ ] `test_city_isolation` — perturb city B's values, assert city A's features are unchanged.
- [ ] `weather_ml/splits.py`:
  - `chronological_split(df, val_start="2023-01-01", test_start="2024-01-01")` → 3 frames.
  - `purged_time_series_cv(n_splits=5, horizon_hours=24)` → `TimeSeriesSplit(n_splits=5, gap=24)`.
  - `holdout_city_split(df, holdout=["reykjavik", "singapore"])`.
- [ ] **Notebook 04** `04_features_and_leakage.ipynb` — build features by importing the library. Then a **deliberate demo**: train a model using `humidity_{t+24}`, get a spectacular MAE of ~0.4 °C, then explain why that number is a lie. **This is the most valuable half hour in the project.** Run the leakage test live.
- [ ] **Notebook 05** `05_validation.ipynb` — same model, random `train_test_split` vs chronological split. The random split reports 30–50% better MAE, and **that gap is pure self-deception.**

**Why random splitting is wrong here — three independent reasons:**

1. **Autocorrelation means near-duplicate rows straddle the split.** A random test row at 14:00 has its 13:00 and 15:00 neighbours in training, ~99% correlated. You measure interpolation between memorized neighbours, not generalization.
2. **The future informs the past.** Training on 2025 to predict 2019 is a capability you'll never have at inference time.
3. **It hides regime shift.** Random splitting makes train and test climatologically identical; real deployment means predicting a season you've never seen.

> **`gap=24` is the piece nearly every tutorial skips.** Your target at time `t` is the temperature at `t+24`. Without a gap, the last training row's *target* is the same physical measurement as the first validation row's *feature* — the label bleeds across the fold boundary. If you take one thing from this checkpoint, take this.

**Multi-city wrinkle:** with 10 cities interleaved, a row-index split cuts mid-timestamp. Split by *timestamp value*, then assert `train.time_utc.max() + 24h <= val.time_utc.min()`.

**The test set is touched exactly once**, at the very end, after all decisions are frozen.

**Acceptance:** `pytest tests/test_features.py` passes. **Then deliberately break a rolling window** (`.rolling(24)` without `.shift(1)`) and confirm the test **fails**; revert. A leakage test that has never failed hasn't been verified.

### CP4 — Models and training · ~4h

- [ ] **Notebook 06** `06_linear_baseline.ipynb` — `Pipeline([("scale", StandardScaler()), ("model", Ridge())])`. Concept: a Pipeline is a **leakage-prevention device**, not a tidiness device. Inspect coefficients; note that scaled coefficients ≠ causal importance.
- [ ] **Notebook 07** `07_gradient_boosting.ipynb` — `HistGradientBoostingRegressor` (in sklearn, fast, native NaN handling, no extra dependency — **do not reach for XGBoost/LightGBM yet**). Concepts: boosting intuition, `max_iter`/`learning_rate`/`max_leaf_nodes`, overfitting, early stopping on a *chronological* validation set. Use **permutation importance**, not built-in gain importance, which is misleading with correlated features — and your lags are extremely correlated.
- [ ] `weather_ml/evaluate.py` → `mae`, `rmse`, `skill_score`, `results_table()`. **One table, every model gets a row:**

  ```
  model                 MAE(°C)  RMSE  skill vs persistence  skill vs climatology
  climatology              3.87  4.92                -67.5%                  0.0%
  persistence              2.31  3.14                  0.0%                 40.3%
  ridge                    2.08  2.79                 +9.9%                 46.3%
  hist_gbdt                1.87  2.51                +19.0%                 51.7%
  hist_gbdt (unseen city)  2.34  3.08                 -1.3%                 39.5%
  ```

  `skill = 1 - MAE_model / MAE_reference`, always reported as a percentage alongside raw MAE. That last row is deliberate — it's plausible the global model barely beats persistence on unseen cities, and if so **that's the real product number.**
- [ ] **Notebook 08** `08_results_and_errors.ipynb` — the results table, then error analysis: MAE by city, by month, by local hour, by |Δtemp| regime. Plot the 20 worst predictions and look at what the weather was doing. Held-out-city evaluation. Conclusion → which model ships.
- [ ] Expand to all 10 cities and refetch.
- [ ] `scripts/train.py --model hist_gbdt --version v1` — load parquet → `make_features` → `chronological_split` → fit with early stopping on val → refit on train+val → score once on test → score baselines on the same rows → score held-out cities → write artifact + metadata → print the table.
- [ ] Artifacts, **committed** so a fresh clone runs with zero training:
  - `ml/models/t24h_hgb_v1.joblib` — the fitted `Pipeline`.
  - `ml/models/t24h_hgb_v1.metadata.json` — version, target, horizon, units, `trained_at`, git commit, data manifest SHA, sklearn/python versions, train/test ranges, cities, **`feature_names`**, and metrics for both eval axes.
  - `ml/models/current.json` → `{"active": "t24h_hgb_v1"}`. Promoting a model is a one-line commit.

> **`feature_names` is load-bearing.** Column *order* matters to a fitted sklearn estimator, and pandas will hand you a differently-ordered frame without complaint. The API reorders to match and raises if any name is missing — otherwise the model silently serves confident nonsense.

Bump `v1 → v2` on any change to features, data range, or model class. **Never overwrite.**

> **Notebook hygiene:** Restart & Run All before believing any number (out-of-order execution produces irreproducible results). Run `nbstripout --install` — notebook JSON makes diffs unreadable and leaks outputs into history. Logic the API needs lives in `weather_ml/`, never in cells. Each notebook ends with a "what surprised me" markdown cell — **that cell is the actual deliverable.**

**Acceptance:** `python -m scripts.train` prints the full results table with both baselines and both eval axes.

### CP5 — FastAPI sidecar · ~3h

- [ ] `ml/weather_ml/api/main.py`, port **8000**, bound to **127.0.0.1** (internal service, never `0.0.0.0`).
- [ ] Model loads **once** in a `lifespan` context manager into `app.state.predictor` — not per-request (200ms → 2ms), not at import time (breaks `TestClient`). On sklearn version mismatch: log loudly, still serve. On missing artifact: serve, but `/health` reports `model_loaded: false` and `/predict` returns **503**.
- [ ] `GET /health` → `{"status":"ok","model_loaded":true,"model_version":"...","sklearn_version":"...","expected_mae_c":1.87}`
- [ ] `POST /predict` ← `{"latitude":51.5074,"longitude":-0.1278,"name":"London"}` →
  ```json
  {"target":"temperature_2m","horizon_hours":24,"units":"celsius",
   "issued_at":"...","valid_at":"...",
   "predicted_temp_c":21.4, "baseline_persistence_c":20.0, "current_temp_c":20.0,
   "expected_mae_c":1.87, "model_version":"t24h_hgb_v1"}
  ```
  Returning `baseline_persistence_c` is deliberate — the UI can show "our model says +1.4 °C vs assuming no change," making the model's contribution visible instead of pretending the number came from nowhere.
- [ ] `predictor.py` serve-time path: fetch `past_days=8` from the Open-Meteo **forecast** endpoint (the 168h lag needs 7 days plus slack) → reindex to a complete grid → take the most recent complete hour as `t` → call **the same `make_features`** with `include_target=False` → **assert columns match `metadata["feature_names"]`** (raise a clear 500 rather than serving a wrong number) → predict.
- [ ] `TTLCache(maxsize=512, ttl=900)` keyed on lat/lon rounded to 2dp. Open-Meteo updates hourly, so 15-min caching is accuracy-neutral and cuts upstream calls ~10×.
- [ ] Exception handler rewriting FastAPI's `{"detail": ...}` into `{"error": ...}` so both services share one error contract.
- [ ] `tests/test_api.py` — `TestClient` + `respx` mocking Open-Meteo. Schema, 422 on bad lat/lon, `/health` version, 503 (not 500) when no artifact.
- [ ] `tests/test_train_serve_parity.py` — **golden test.** A frozen observation window (committed JSON) → `make_features` → assert column names *and order* equal `metadata["feature_names"]`, and the prediction matches a committed value within 1e-6. Catches the failure mode where the model still loads but is fed different columns than it was trained on.
- [ ] Mark network-touching tests `@pytest.mark.network` and deselect by default in `pyproject.toml`. A suite that fails on a plane isn't a suite.

> **Train/serve skew is structural here.** Training data is ERA5 (archive endpoint); serving data is IFS analysis (forecast endpoint, `past_days`). Different products from the same provider. Measure it once — pull the same recent week from both and plot the difference. If <0.3 °C, note it in the model card and move on. If larger, retrain using the archive API's `models=ecmwf_ifs` variant so train and serve match.

**Acceptance:** `curl -X POST localhost:8000/predict -H 'Content-Type: application/json' -d '{"latitude":51.5,"longitude":-0.13}'` returns a plausible temperature.

### CP6 — Integration · ~3h

- [ ] **`app.js`** — `app.get("/api/forecast", forecastLimiter, ...)`:
  - **A separate limiter instance**, not the shared `weatherLimiter`. `express-rate-limit` v7 counts per key per *instance* — sharing one means each page load burns two units of the same 60-request budget, silently halving the app's usable rate. Cap 30, since this route costs two network hops plus inference.
  - `fetch(url, { signal: AbortSignal.timeout(3000) })` — without a timeout, a hung sidecar hangs the browser request until the OS gives up.
  - `ML_SERVICE_URL` env (default `http://127.0.0.1:8000`); set empty to short-circuit to `{available:false}`, so a fresh clone with no Python still runs the weather app perfectly.
- [ ] **`public/index.html`** — inside `#result`, after `.details`:
  ```html
  <section id="forecast" class="forecast" hidden>
    <h3 class="forecast-title">Tomorrow, same time</h3>
    <p id="forecastTemp" class="forecast-temp"></p>
    <p id="forecastMeta" class="forecast-meta"></p>
    <p id="forecastNarrative" class="forecast-narrative" hidden></p>
  </section>
  ```
  `#forecastNarrative` is present but hidden from day one so **Spec 02 is a pure JS change with no HTML churn.** Every node pre-created and empty.
- [ ] **`public/script.js`**:
  - `let lastForecast = null;` stored in **metric**, like `lastWeather`. The °C/°F toggle must convert it too, or you get a Celsius forecast under a Fahrenheit current temp.
  - `renderForecast()` called from the existing `render()`, reusing `celsiusToFahrenheit`. Since the toggle already calls `render()`, it works with no changes to the toggle handler.
  - `fetchForecast(lat, lon)` fired from `fetchWeather` after a successful render — **fire-and-forget, never awaited before painting.** Current weather must never wait on the ML service. On `available === false` or any throw: keep hidden, **do not call `showError`**.
  - **Race guard.** The current code has no `AbortController` and no dedup — fine with one request, but now there are two and the second is slower. Type "London" then immediately "Tokyo" and London's forecast can paint under a Tokyo heading. Use a monotonic counter (simpler than `AbortController`, and it teaches the concept):
    ```js
    let requestId = 0;
    // in fetchWeather:      const id = ++requestId;
    // before every paint:   if (id !== requestId) return;
    ```
    Thread `id` through to `fetchForecast`.
  - Copy: `#forecastTemp` → `"21°C"`; `#forecastMeta` → `"+1° vs now · ±2° typical error · model t24h_hgb_v1"`. Showing expected error inline reinforces the whole lesson — **a forecast without an uncertainty band is a lie.**
- [ ] **`public/style.css`** — append `.forecast*` rules reusing the existing `:root` custom properties only (no new colors). Reuse the `fadeIn` keyframe. `.forecast-temp` deliberately smaller than `.temp` so current conditions stay the hero. Extend the existing 420px media query.
- [ ] Node tests: `/api/forecast` returns `{available:false}` when `ML_SERVICE_URL` is unset and on `ECONNREFUSED`; 400 on bad coords.

**Acceptance — Phase A is done:**
1. `npm run dev`, search a city → current weather **and** forecast render.
2. Toggle °C/°F → **both** convert.
3. **Kill the Python process**, reload, search again → current weather renders perfectly, **no error banner, no console noise**, forecast section absent.
4. Type two cities in fast succession → no stale forecast paints under the wrong heading.

### CP7 — Docs and DX · ~1h

- [ ] Add `concurrently` as a devDependency:
  ```json
  "dev:ml":  "cd ml && .venv/bin/uvicorn weather_ml.api.main:app --reload --port 8000",
  "dev":     "concurrently -n web,ml -c cyan,magenta \"npm:dev:web\" \"npm:dev:ml\"",
  "test:ml": "cd ml && .venv/bin/pytest"
  ```
  Calling `.venv/bin/uvicorn` directly avoids needing an activated venv. Over a Makefile: no extra tool, works on Windows, colour-prefixed logs, one Ctrl-C kills both.
- [ ] `ml/README.md` — setup, how to regenerate data, the ML lifecycle commands.
- [ ] **Update `CLAUDE.md` for the new architecture** — the `app.js`/`server.js` split, `lib/coords.js`, `/api/forecast`, the `ml/` sidecar, and the new npm scripts. Promote its "Conventions" section to a **"hard constraints"** section covering the six rules at the top of this spec.
- [ ] Update `README.md` and `.env.example` (add `ML_SERVICE_URL`).
- [ ] Optional: `.github/workflows/ci.yml` with two jobs (node `npm ci && npm test`; python `uv` + `pytest` with network tests deselected).

**Acceptance:** a fresh clone can be set up and run from the docs alone.

---

## Gotcha index

1. **`python3` is 3.14.2** — use `uv venv --python 3.12`; the scientific stack lags new CPython releases.
2. **Pin `scikit-learn` exactly** — joblib artifacts aren't version-portable.
3. **Open-Meteo defaults wind to km/h** — force `wind_speed_unit=ms` to match OWM and the UI.
4. **Always `timezone=UTC`** in requests; store tz-aware UTC; convert only for local-hour features.
5. **Reindex to a complete hourly grid and assert it** — `shift(24)` means 24 *rows*, and one missing hour silently corrupts every lag downstream.
6. **`groupby("city_slug").shift()`, never a bare `shift()`** — a bare shift crosses city boundaries silently.
7. **Don't re-fetch in a notebook cell** — `fetch_data.py` skips existing raw files by default; 11 years × 10 cities ≈ 2,800 billed calls against a 10k/day budget.
8. **`TimeSeriesSplit` without `gap=24`** leaks the target across every fold boundary. Almost every tutorial omits it.
9. **Column order matters to a fitted sklearn model** — assert against `metadata["feature_names"]` at serve time.
10. **Train/serve skew is structural** (ERA5 vs IFS) — measure it once, record it in the model card.
11. **Separate rate-limiter instances per route** — sharing one silently halves the weather app's budget.
12. **The forecast introduces a race** the single-request code never had — add the monotonic `requestId` guard.
13. **Restart & Run All before trusting a notebook number**; `nbstripout` before committing.
