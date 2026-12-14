# RiftLedger — Fearless Draft & Automated Macro Scouting Engine for Cloud9 Kia

> **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026** · Category 2 (League of Legends) · Built by **Team NoA** (MIT License)

**RiftLedger** is a zero-backend, coaching-room analytics suite built for **Cloud9 Kia**'s League of Legends coaching staff. Powered by a streaming Python 3.12 ETL engine developed and inspected in **JetBrains PyCharm Community**, RiftLedger ingests all **745 official GRID League of Legends series (1,697 verified completed games across 44 teams, 157 champions, and 20 tournaments from 2025-01-15 to 2026-10-13)** without decompressing raw `.zst` feeds to disk or committing any proprietary GRID data to Git.

---

## Core Modules

1. **Module 1 — Modular Bo5 Hard Fearless Draft Organizer**
   - Full 10-ban / 10-pick interactive draft board across **Games 1–5** with automatic Hard Fearless champion lock carryover from prior games.
   - One-click **Official GRID Bo5 Series Loader** (including real Cloud9 Kia 5-game series such as `#2953533` Cloud9 Kia vs FlyQuest, LCS Split 2 2026).
   - **Live Draft Winrate Impact Meter**: Transparent Empirical Bayes log-odds model decomposing win probability into 6 explicit factors (*Side Baseline, Champion Meta, Team Comfort, Pair Synergy, H2H Counters, Fearless Pool Pressure*).
   - **Data-Backed "How to Win" Counter Insights** and next-pick / priority-ban recommendations, each displaying exact `n/N` sample sizes and clickable **Match Provenance** drawers citing GRID `series_id` and `game_number`.

2. **Module 2 — Automated Macro Scouting Board (+ Cloud9 Self-Scouting)**
   - Instant scouting across all **44 pro teams** (LCK, LEC, LTA North/South, LCS) plus a one-click **`C9 Self-Scout`** toggle for internal Cloud9 Kia audits.
   - **Patch, Side (All / Blue / Red), and Player Focus** filters.
   - **Original Schematic Summoner's Rift Tactical Canvas (SVG)**: Projects real GRID coordinates (`x: 0..15000, y: -300..14700`) for early jungler pathing vectors (1:30–4:30), 0–14m kill & First Blood coordinates, Voidgrub/Dragon priority pins with win-conversion rates, and lane turret-plate distributions.
   - **Gold Differential Timeline (`@5m–@25m`)**, **Bo5 Fearless Game 1–5 Depletion Curve**, **Draft-to-Macro Causal Linkage** (how signature picks shift 14m gold lead & objective priority), and active 5-player comfort pools.

3. **Module 3 — One-Click Pre-Match Coach Brief Exporter**
   - Compiles the active matchup, current Fearless Draft board state, Draft-to-Macro deltas, How-to-Win gameplan, and verified GRID match provenance into printable **Markdown (`.md`)** and structured **JSON (`.json`)** coaching dossiers.

---

## Measured Official GRID Dataset Coverage & Data Hygiene

Computed directly via `python -m pipeline.cli --workers 10` in **17.07 seconds** (streaming `.jsonl.zst` in parallel):

| Metric | Verified Value |
| :--- | :--- |
| GRID LoL Series Files Scanned | `745` (`lol/events_*_grid.jsonl.zst`) |
| Feed Sessions Parsed | `746` (`728` valid, `18` invalid excluded) |
| Dual-Session Series Handled | `1` (`#2885343`: Session 1 valid 2 games kept, Session 2 invalid fragment skipped) |
| Rolled-Back Games Excluded | `1` (`series-!started-game` rollback filter) |
| Valid Completed Games Indexed | `1,697` (Blue side win rate: `52.68%`, `894/1,697`) |
| Pro Teams / Champions / Events | `44` teams · `157` champions · `20` tournament splits |
| Date Coverage | `2025-01-15` to `2026-10-13` (Patches `15.1` – `16.17`) |
| Cloud9 Kia Sample (`team_id: 47351`) | `142` valid games across `53` series (`63.4%` WR; Blue `72.5%` vs Red `54.8%`) |
| Pairwise Matrices Indexed (`n >= 4`) | `2,104` duo synergies · `5,316` head-to-head counter matchups |

> **GRID Data License Compliance:** Raw `.zst` feeds, decompressed `.jsonl`, `meta/*.csv`, and `series.csv` are excluded via `.gitignore` and never committed. Only compact aggregate statistical indices (`web/public/data/*.json`) are bundled for zero-backend static hosting.

---

## JetBrains Tooling & Quality Verification

RiftLedger's Python ETL and statistical modeling engine (`pipeline/`) was developed, configured, and statically audited using **JetBrains PyCharm Community Edition 2025.2.6.1** (`build PC-252.28539.58`):

- Committed clean `.idea/` project configuration (`.idea/app.iml`, `.idea/modules.xml`, `.idea/misc.xml`, `.idea/inspectionProfiles/Project_Default.xml`, `.idea/runConfigurations/*.xml`) using portable `$PROJECT_DIR$` macros with zero machine-specific paths or secrets.
- Configured a strict inspection profile (`RiftLedger Python Strict`) and ran PyCharm's headless inspection engine (`bin/inspect.bat`) iteratively across all 9 Python pipeline & test files:
  - **Pass 1** caught 4 real scope-shadowing defects (`PyShadowingNamesInspection`) in `pipeline/aggregator.py`.
  - **Pass 2** (with Python 3.12.10 SDK bound) exposed 8 untyped `defaultdict(lambda: ...)` type-checker warnings (`PyTypeCheckerInspection`) in `pipeline/aggregator.py`.
  - **Pass 3** (after refactoring to typed `@dataclass(slots=True)` accumulators) achieved **0 TypeChecker, 0 Shadowing, 0 InconsistentReturn, 0 UnresolvedReference, and 0 PEP 8 warnings**, verified alongside `pytest` (`7 passed in 0.42s`).
- See [AI_SHOWCASE.md](AI_SHOWCASE.md) for the full engineering workflow story (Bonus Prize entry).

---

## Architecture

```text
app/
├── .idea/                     # Portable JetBrains PyCharm project, inspection profile & run configs
├── pipeline/                  # Python 3.10+/3.12 streaming GRID ETL & statistical engine
│   ├── config.py              # STL_DATA_DIR resolver, Rift bounds, lane anchors
│   ├── parser.py              # Streaming .zst parser (multi-session, rollback, 5-role inference, telemetry)
│   ├── aggregator.py          # Parallel corpus aggregator -> compact static JSON bundles
│   ├── draft_model.py         # Transparent Empirical Bayes Fearless Draft probability & recommendation model
│   ├── cli.py                 # CLI entry point (`python -m pipeline.cli`)
│   └── tests/                 # Unit + real GRID integration pytest suite
├── web/                       # React 19 + TypeScript (strict) + Vite + Tailwind CSS v4 frontend
│   ├── public/data/           # Precomputed aggregate JSON (zero raw GRID feeds)
│   └── src/                   # Modular UI: FearlessDraftModule, MacroScoutingModule, CoachBriefModule
└── dist/                      # Zero-backend static production build (GitHub Pages ready w/ .nojekyll)
```

---

## Quick Start (< 2 Minutes)

### 1. Run the Zero-Backend Web App Locally
No API keys, no database, and no server backend are required:

```bash
cd web
npm install
npm run build      # outputs static production bundle to ../dist/
npm run preview    # serves ../dist/ locally
```

### 2. Rebuild Analytics from Official GRID Starter Data (Optional)
Clone the official hackathon data repo next to this project (never inside it):

```bash
python -m venv .venv
# Windows PowerShell:
.\.venv\Scripts\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate

pip install -r requirements.txt
pytest -v
python -m pipeline.cli --data-dir ../stl-hackathon-2026-grid-starter --workers 8
```

### 3. Run JetBrains PyCharm Inspections Headlessly
Open `app/` in **JetBrains PyCharm Community** (run configurations **Build GRID LoL Analytics** and **Run Pipeline Tests (pytest)** load automatically), or execute headless inspections:

```powershell
& "C:\Program Files\JetBrains\PyCharm Community Edition 2025.2.6.1\bin\inspect.bat" `
  "$PWD" "$PWD\.idea\inspectionProfiles\Project_Default.xml" "$PWD\.inspect_out" -d "$PWD\pipeline" -v2
```

---

## IP & Riot Games Policy Compliance

- **100% Original Vector Assets:** All champion role glyphs, avatars, and the schematic Summoner's Rift tactical blueprint are original geometric SVGs. Zero Riot Games splash art, official Riot logos, or copyrighted audio/music are used.
- **License:** Source code is released under the [MIT License](LICENSE) by **Team NoA**. Official match telemetry is provided by GRID for the Sky's The Limit 2026 Hackathon; this project is not endorsed by Riot Games.
