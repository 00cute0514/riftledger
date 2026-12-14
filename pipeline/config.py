"""Configuration constants and dataset path discovery for RiftLedger."""

from __future__ import annotations

import os
from pathlib import Path

CLOUD9_TEAM_ID = "47351"
CLOUD9_TEAM_NAME = "Cloud9 Kia"

ROLES: tuple[str, ...] = ("TOP", "JGL", "MID", "BOT", "SUP")

# Summoner's Rift playable bounds from official GRID feeds
MAP_MIN_X = 0.0
MAP_MAX_X = 15000.0
MAP_MIN_Y = -300.0
MAP_MAX_Y = 14700.0

# Gold-difference sampling timestamps in minutes
GOLD_SNAPSHOT_MINUTES: tuple[int, ...] = (5, 10, 14, 20, 25)

# Early laning / pathing windows in game seconds
EARLY_ROLE_START_SEC = 90
EARLY_ROLE_END_SEC = 480
EARLY_JUNGLE_END_SEC = 270
EARLY_KILL_CUTOFF_SEC = 840  # 14 minutes

# Canonical Summoner's Rift lane anchor points (x, y) for 3-lane Hungarian/permutation matching
LANE_ANCHORS: dict[str, tuple[float, float]] = {
    "TOP": (2600.0, 12100.0),
    "MID": (7400.0, 7400.0),
    "BOT": (12100.0, 2600.0),
}

# Standard pro tournament 20-step draft order (sequenceNumber 1..20)
DRAFT_ORDER_TEMPLATE: tuple[tuple[str, str], ...] = (
    ("blue", "ban"),
    ("red", "ban"),
    ("blue", "ban"),
    ("red", "ban"),
    ("blue", "ban"),
    ("red", "ban"),
    ("blue", "pick"),
    ("red", "pick"),
    ("red", "pick"),
    ("blue", "pick"),
    ("blue", "pick"),
    ("red", "pick"),
    ("red", "ban"),
    ("blue", "ban"),
    ("red", "ban"),
    ("blue", "ban"),
    ("red", "pick"),
    ("blue", "pick"),
    ("blue", "pick"),
    ("red", "pick"),
)


def resolve_data_dir(explicit_path: str | Path | None = None) -> Path:
    """Resolve the local GRID starter dataset directory without hardcoding machine paths."""
    candidates: list[Path] = []
    if explicit_path is not None:
        candidates.append(Path(explicit_path))
    env_dir = os.environ.get("STL_DATA_DIR")
    if env_dir:
        candidates.append(Path(env_dir))

    repo_root = Path(__file__).resolve().parent.parent
    candidates.extend(
        [
            repo_root.parent / "stl-hackathon-2026-grid-starter",
            repo_root.parent / "grid-starter",
            Path.cwd().parent / "stl-hackathon-2026-grid-starter",
            Path.cwd().parent / "grid-starter",
        ]
    )

    for candidate in candidates:
        if (candidate / "lol" / "series.csv").is_file() and (
            candidate / "meta" / "games.csv"
        ).is_file():
            return candidate.resolve()

    searched = ", ".join(str(c) for c in candidates)
    raise FileNotFoundError(
        f"Could not locate GRID starter dataset (expected lol/series.csv & meta/games.csv). "
        f"Set STL_DATA_DIR or pass --data-dir. Searched: {searched}"
    )


def default_output_dir() -> Path:
    """Return the default static JSON output directory consumed by the web app."""
    return Path(__file__).resolve().parent.parent / "web" / "public" / "data"
