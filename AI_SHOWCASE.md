# AI-Powered Engineering Workflow Story — Building RiftLedger with JetBrains PyCharm

> **Bonus Prize Submission: Best AI-Powered Workflow Story ($1,000)** · Built by **Team NoA**

Building a tournament-grade League of Legends scouting and Bo5 Hard Fearless Draft platform on top of **1.33 GB of compressed GRID event feeds (745 series, 1,697 games, ~50–150× larger uncompressed)** under strict license, accuracy, and latency constraints required disciplined systems engineering—not one-shot code generation. Here is the concrete, evidence-backed story of how pairing **AI coding workflows** with **JetBrains PyCharm Community Edition** turned raw esports telemetry into a verified Cloud9 Kia coaching tool.

---

## 1. Schema-First Streaming Exploration (Zero Blind Assumptions)

Uncompressing all 745 GRID `.jsonl.zst` feeds would explode disk usage and risk accidentally leaking proprietary match data into Git. Before writing a single line of application code, our AI-assisted discovery pass streamed a single Cloud9 Kia Bo5 (`events_2796218_grid.jsonl.zst`, 4,364 envelopes) and the known dual-session caveat series (`events_2885343_grid.jsonl.zst`) to uncover four non-obvious data realities:

1. **Missing explicit role labels:** `player.roles` is an empty list `[]` across LoL feeds. Instead of guessing or hardcoding a brittle champion-to-role dictionary (which breaks on pro flex picks like Neeko, Rumble, or Corki), we designed a **global optimal 5-role inference algorithm** (`infer_team_roles` in `pipeline/parser.py`):
   - `JGL`: highest `unitKills("neutralMinion")`.
   - `SUP`: lowest `unitKills("minion")`, tie-broken by highest `visionScore`.
   - `TOP / MID / BOT`: globally optimal 1-to-1 permutation matching each remaining player's 90–480s mean `{x, y}` coordinates against canonical Summoner's Rift lane anchors (3! = 6 exact permutations).
   - **Verified accuracy:** Automatically classified **Cloud9 Kia** (`Thanatos TOP, Blaber JGL, Loki MID, Zven BOT, Vulcan SUP`), **FlyQuest** (`Bwipo, Inspired, Quad, Massu, Busio`), and **T1** (`Doran, Oner, Faker, Gumayusi, Keria`) with zero manual overrides.
2. **Real trailing whitespace in pro player names:** Direct inspection revealed `'Loki '` with a trailing space in raw feeds—fixed at ingestion via `.strip()`.
3. **Dual-session & rollback hygiene:** Splitting feeds on `grid-started-feed`, dropping `valid: false` sessions (18 invalid sessions, including Session 2 of `#2885343`), and filtering `series-!started-game` rollbacks (1 rolled-back game) produced **exactly 1,697 valid finished games**—matching GRID's `meta/games.csv` ground truth to the exact integer.
4. **High-frequency gold & early pathing telemetry:** Tracking `totalMoneyEarned` across both partial `seriesState` and `actor/target.state.game` yielded `@5m/@10m/@14m/@20m/@25m` gold curves and 15-second early jungler vectors (90–270s) across the entire 745-series corpus in **17.07 seconds** via 10-worker streaming multiprocessing.

---

## 2. How JetBrains PyCharm Caught Real Bugs That Unit Tests Missed

Passing unit tests (`pytest`: 7/7 passed) is necessary, but static analysis in **JetBrains PyCharm Community 2025.2.6.1** (`build PC-252.28539.58`) caught two real structural defects in AI-drafted aggregation code during headless `bin/inspect.bat` runs using our committed `.idea/inspectionProfiles/Project_Default.xml` (`RiftLedger Python Strict`):

| Inspection Pass | PyCharm Finding | Root Cause & Engineering Fix | Result |
| :--- | :--- | :--- | :--- |
| **Pass 1** | `PyShadowingNamesInspection` (**4 warnings** in `pipeline/aggregator.py` lines 211, 213, 529, 1044) | Inner helper `_build_path(side_key)` and loop lambdas shadowed outer loop variables `side_key`, `sec_mid`, and `g`—a classic maintainability hazard in large analytics functions. | Renamed inner parameters to `target_side`, `bucket_sec`, and `gm`. |
| **Pass 2** | `PyTypeCheckerInspection` (**8 warnings** in `pipeline/aggregator.py` lines 806–815) | Once Python 3.12.10 SDK was bound, PyCharm flagged `collections.defaultdict(lambda: {...})` nested inside `dict[str, Any]` (`Expected type 'SupportsIndex \| slice', got 'str'`). Dynamic untyped dicts hid field contracts from both IDE refactoring and future contributors. | Refactored to strongly typed `@dataclass(slots=True)` accumulators (`_PlayerAcc` and `_PlayerChampAcc`), simultaneously cutting per-player memory overhead and guaranteeing static type safety. |
| **Pass 3** | Final Verification | Re-ran PyCharm `inspect.bat` across all 9 Python modules + `pytest -v`. | **0 TypeChecker, 0 Shadowing, 0 InconsistentReturn, 0 UnresolvedReference, 0 PEP 8 warnings** · `7 passed in 0.42s`. |

---

## 3. Closed-Loop Visual & Mathematical QA (AI Catching Its Own Flaws)

Rather than stopping at a green Vite production build (`tsc -b && vite build`, 1.16s), we enforced an automated headless Chromium Playwright E2E gate (`1920x1080` and `1280x800`) combined with direct pixel-level inspection of rendered screenshots:

- **Mathematical calibration catch:** Reviewing the live Fearless Draft screenshot revealed that summing 25 unscaled 5×5 cross-team counter pairs pushed complete 10-pick drafts too aggressively toward 75%/25% extremes. We recalibrated the pairwise synergy (`0.22`) and counter (`0.16`) log-odds coefficients simultaneously across **both** `pipeline/draft_model.py` and `web/src/lib/draftEngine.ts`, keeping Python unit tests and TypeScript runtime predictions bit-for-bit aligned.
- **Visual typography catch:** Inspecting the rendered `1920x1080` Macro Scouting capture surfaced two subtle chart polishes—Y-axis rounding asymmetry on `GoldTimelineChart` (`+1.5k / +0.8k`) and slight proximity between the `MID` plate label and Red-side jungler path on `TacticalRiftMap`. Fixing both took 2 minutes and immediately elevated visual clarity.
- **Payload architecture catch:** Our initial monolithic `scouting_teams.json` reached `5.2 MB`. Splitting per-team scouting telemetry into on-demand `web/public/data/teams/{team_id}.json` files cut initial app payload by **>75%**, allowing instant page boot and seamless team switching across all 44 pro teams on zero-backend static hosting.

---

## 4. Reproducible Takeaway for Coaching-Room Software

The highest-leverage AI coding pattern on real esports telemetry is a **tight four-stage loop**:
1. **Stream-inspect real data first** (never assume schemas or invent stats).
2. **Enforce static contracts with JetBrains PyCharm** (`inspect.bat` + `.idea/` profiles + typed dataclasses).
3. **Keep analytical models transparent and mirrored** (white-box Empirical Bayes log-odds with clickable match provenance `n/N`).
4. **Verify rendered pixels and E2E flows in real Chromium** before declaring done.
