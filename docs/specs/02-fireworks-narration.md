# Spec 02 — Fireworks AI Forecast Narration

**Status:** Not started
**Depends on:** [Spec 01 — Temperature Forecasting](./01-temperature-forecasting.md) **complete through CP7**
**Blocks:** nothing

---

## Goal

Add a natural-language layer that narrates the ML model's forecast: two or three plain-language sentences explaining what tomorrow looks like, grounded strictly in the numbers the model produced.

> **Do not start this spec before Spec 01 is finished through CP7.** The LLM layer is the fun part and it will absorb unlimited time. Spec 01 is the part that teaches data science; this one teaches AI engineering. They're different skills, and the ordering is deliberate.

Concretely, this spec needs Spec 01 to have delivered: a trained model artifact, a working `POST /predict` on the sidecar returning `predicted_temp_c` / `baseline_persistence_c` / `expected_mae_c`, the `/api/forecast` Express route with its degradation contract, and the `#forecastNarrative` element already sitting hidden in `index.html`.

## What this actually teaches

Different discipline from Spec 01. This is not data science — you are calling a model, not training one. The real skills here:

- **Grounding** — keeping a generative model tethered to numbers it was given rather than numbers it invents.
- **Prompt versioning and cache invalidation** — the unglamorous plumbing that makes prompt iteration measurable instead of vibes-based.
- **Evaluating non-deterministic output** — the genuinely underrated skill, and the largest section of this spec.
- **Failing soft** — an optional AI feature must never degrade the product when it's unavailable.

---

## Verified facts

- **Fireworks endpoint** — `POST https://api.fireworks.ai/inference/v1/chat/completions`, header `Authorization: Bearer <key>`, **OpenAI-compatible** request/response shape. Model IDs look like `accounts/fireworks/models/<model-name>`.
- Because it's OpenAI-compatible, you can use `httpx` directly — no vendor SDK needed. Keep it to `httpx`, which is already a dependency from Spec 01.
- **Pick the current model ID at implementation time.** Model availability on inference providers churns fast; check the Fireworks model catalogue rather than trusting a hardcoded ID from this document.

## Hard constraints

These carry over from Spec 01 and must survive this phase intact:

1. **The weather app must work with Python entirely uninstalled**, and now also: **with `FIREWORKS_API_KEY` unset.** Both degradations are independent and both must be silent.
2. **CSP stays untouched.** The Fireworks call is server-side only. **Explicitly do not add `api.fireworks.ai` to `connectSrc`** — if you feel the need to, the API key has moved to the client, which is the bug. The CSP surviving both phases unchanged is a signal the architecture is right.
3. **No `innerHTML` for model output.** The narrative is set with `textContent`, so a model that emits HTML or markdown renders as literal text. The CSP is a second line of defence, not the first.
4. **The API key never leaves the Python process.** Express never sees it, the browser never sees it.

---

## Design decisions

### It lives in the FastAPI sidecar, not Express

`ml/weather_ml/api/explain.py`, exposed as `POST /explain`.

The narration's entire job is to describe the ML model's output, and the sidecar already holds the prediction, the persistence baseline, the expected error, and the recent observation window — in process, as Python objects. Putting it in Express means serialising all of that across a hop and maintaining prompt logic in a second language. It also concentrates every "AI" concern — one API key, one cache, one eval harness, one prompt version — in one place.

*Counter-case worth naming:* if you later want narration **without** the ML model, Express would be the simpler home. That's not this product.

### A separate `/explain`, not `/predict?explain=true`

So `/predict` stays fast and fully functional when the LLM is off, and so the two have independent timeouts, rate limits, and failure modes. A slow or failing LLM must not make the forecast slow or failing.

### Fail soft, unlike the weather key

`server.js` fails fast on a missing `OPENWEATHER_API_KEY` because the app is worthless without it. The narration is optional, so a missing `FIREWORKS_API_KEY` returns `{"available": false, "reason": "not_configured"}` and the service starts normally.

### Non-streaming for v1

A 2–3 sentence narrative is ~60 tokens, roughly one second. Streaming would require SSE through **two** hops (FastAPI `StreamingResponse` → Express passthrough → browser `EventSource`), break the uniform `res.json()` contract both routes share, complicate caching (you can't cache a stream without buffering it anyway), and complicate the strict-`textContent` render path. All that for one second. Revisit only if the narrative grows to a paragraph.

---

## Implementation

### CP8 — The narration path · ~2h

#### Sidecar: `ml/weather_ml/api/explain.py`

- [ ] `POST /explain`:
  ```json
  // request
  {
    "city": "London",
    "current": {"temp_c": 20, "feels_like_c": 19, "humidity": 72,
                "wind_speed_ms": 3.1, "description": "light rain"},
    "forecast": {"predicted_temp_c": 21.4, "baseline_persistence_c": 20.0,
                 "valid_at": "2026-07-28T14:00:00Z", "horizon_hours": 24,
                 "expected_mae_c": 1.87, "model_version": "t24h_hgb_v1"}
  }
  ```
  ```json
  // response
  {"available": true,
   "narrative": "Tomorrow afternoon should be a touch warmer than today, around 21 °C …",
   "model": "accounts/fireworks/models/…",
   "prompt_version": "v1",
   "cached": false,
   "usage": {"prompt_tokens": 214, "completion_tokens": 61}}
  ```

- [ ] **Prompt design.** System message pins:
  - 2–3 sentences, plain language, no jargon.
  - **Use only the numbers provided — never invent, extrapolate, or add conditions not in the input.**
  - Always convey uncertainty using `expected_mae_c`; never claim precision beyond that band.
  - No "as an AI", no emoji, no markdown.

  User message is a **compact JSON block of the numbers, not prose.** Models round and mangle numbers embedded in sentences far more often than numbers in structured fields.

  Params: `temperature: 0.3`, `max_tokens: 150`.

- [ ] **`PROMPT_VERSION = "v1"`** as a module constant, returned in the response **and included in the cache key.** Non-obvious and essential: without it, editing the prompt silently serves stale narratives from cache and your eval results measure nothing.

- [ ] **Key handling.** `FIREWORKS_API_KEY` in the repo-root `.env`, plus a line in `.env.example`.

  > uvicorn runs with cwd `ml/`, so a bare `load_dotenv()` finds nothing. Pass an explicit path: `load_dotenv(Path(__file__).resolve().parents[3] / ".env")`.

- [ ] Timeout on the Fireworks call (~8s). Any failure → `{"available": false, "reason": "..."}`, logged server-side. Reasons: `"not_configured" | "timeout" | "upstream_error" | "budget"`.

#### Express: `app.js`

- [ ] `app.get("/api/explain", explainLimiter, ...)` — same graceful-degradation contract as `/api/forecast` (200 with `{available:false}`, never an error status), longer timeout (`AbortSignal.timeout(10000)`), **tighter limiter instance** (`max: 20` per 15min — separate instance, per the Spec 01 note about `express-rate-limit` counting per instance).
- [ ] Express forwards **its own** `/api/weather` + `/api/forecast` results. It does **not** accept a client-supplied narrative context — that would be a prompt-injection surface where a user controls what the LLM is told.
- [ ] Add `FIREWORKS_API_KEY` to `.env.example`.

#### Frontend: `public/script.js`

- [ ] `fetchExplain()` fires **after** the forecast lands (it depends on the forecast's numbers). Fire-and-forget; never blocks a paint.
- [ ] Sets `forecastNarrative.textContent` and unhides the element. The element already exists hidden from Spec 01 CP6 — **no HTML changes needed.**
- [ ] Failure or `available: false` → stays hidden, silent. **Never call `showError`.**
- [ ] Thread the `requestId` race guard through, same as `fetchForecast`.

**Acceptance:**
1. With `FIREWORKS_API_KEY` set → a narrative sentence appears under the forecast.
2. **Unset the key and restart** → app and forecast work exactly as before, narrative silently absent, no console noise.
3. Kill the Python sidecar → both forecast and narrative absent, current weather perfect.

### CP9 — Cost control and evaluation · ~3h

#### Cost control

- [ ] **TTL cache in the sidecar** — key = `(prompt_version, city, round(predicted*2)/2, round(current), description, hour_bucket)`, TTL 1h. Identical rounded inputs deserve an identical narrative. Expect a high hit rate; people re-search the same cities.
- [ ] **`max_tokens: 150`** bounds worst-case cost per call absolutely.
- [ ] **Log `usage` from every response** to stdout. Cost you can't see is cost you can't control.
- [ ] **Daily budget counter** — past `MAX_LLM_CALLS_PER_DAY` (default 500), return `{"available": false, "reason": "budget"}`. A runaway client loop should cost you an afternoon of narration, not a bill.

#### Evaluation — treat this as a real deliverable

`ml/evals/`, with `results/` gitignored and the golden set tracked.

- [ ] **1. A frozen golden set** — ~25 `/explain` inputs in `ml/evals/golden_inputs.json` (**committed**), deliberately covering edges:
  - large warmup, large cooldown, near-zero change
  - extreme cold, extreme heat
  - high uncertainty (model ≈ persistence)
  - model strongly disagrees with persistence

  Constructing this set teaches you your own failure modes faster than any metric will.

- [ ] **2. Deterministic assertions first** — cheap, fast, run in `pytest`, catch ~80% of real failures with **zero LLM calls**:
  - Every number in the output, regex-extracted, must appear in the input (modulo rounding). **This catches hallucinated figures, the #1 failure mode.**
  - The predicted temperature must actually be mentioned.
  - Sentence count ∈ [1, 4]; length < 400 chars.
  - Banned phrases: "as an AI", "I cannot", "language model", "guarantee", "definitely will".
  - Directional consistency: if `predicted > current + 1`, the text must not contain a cooling word. A crude lexicon is fine and surprisingly effective.

- [ ] **3. LLM-as-judge for what's left** — a rubric (factual consistency / calibration / readability, 1–5 each) scored by a second call. **Three traps to know going in:**
  - Judges systematically prefer **longer** answers.
  - Pairwise judges have strong **position bias** — always evaluate A/B *and* B/A and average.
  - A model judging its own family's output scores it optimistically.

  **Prefer pairwise A/B against a frozen baseline prompt over absolute scores.** "Is v2 better than v1?" is a question judges answer reliably; "is this a 4 or a 5?" is not.

- [ ] **4. Human spot-check of 10 outputs whenever the prompt changes.** There is no substitute and it takes five minutes.

- [ ] **5. Log every eval run** to `ml/evals/results/{date}_{prompt_version}.json` (gitignored) so prompt changes have a measurable before/after instead of a vibe.

**Acceptance:** `pytest ml/tests/ -k eval` passes the deterministic assertions on the golden set. Change the prompt, bump `PROMPT_VERSION`, re-run, and compare against the previous logged run.

---

## Gotcha index

1. **Include `PROMPT_VERSION` in the cache key** — otherwise prompt edits serve stale text and your evals measure nothing.
2. **`load_dotenv()` from uvicorn's cwd finds nothing** — uvicorn runs in `ml/`; pass an explicit path to the repo-root `.env`.
3. **Pass numbers as JSON, not prose** — models mangle figures embedded in sentences far more often than figures in structured fields.
4. **Never accept client-supplied prompt context** — Express forwards its own results, or you've built a prompt-injection surface.
5. **Separate rate-limiter instance** — `express-rate-limit` v7 counts per key per instance; reusing one silently eats another route's budget.
6. **Position bias in pairwise judging is large** — always run both orderings and average.
7. **Don't add `api.fireworks.ai` to the CSP.** If it seems necessary, the key has leaked to the client.
8. **Verify the model ID at implementation time** — inference-provider catalogues churn; don't trust an ID hardcoded in a spec.
