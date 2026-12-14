"""Command-line entry point for building RiftLedger aggregate analytics JSON."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

from pipeline.aggregator import build_all_datasets
from pipeline.config import default_output_dir, resolve_data_dir


def main(argv: list[str] | None = None) -> int:
    """Parse CLI arguments and run the streaming GRID LoL analytics pipeline."""
    parser = argparse.ArgumentParser(
        prog="python -m pipeline.cli",
        description="Build static aggregate LoL scouting and Fearless Draft JSON from official GRID feeds.",
    )
    parser.add_argument(
        "--data-dir",
        type=Path,
        default=None,
        help="Path to local GRID starter dataset (defaults to STL_DATA_DIR or sibling directory).",
    )
    parser.add_argument(
        "--output-dir",
        type=Path,
        default=default_output_dir(),
        help="Output directory for static aggregate JSON files.",
    )
    parser.add_argument(
        "--max-series",
        type=int,
        default=None,
        help="Optional cap on number of series to process (for quick smoke runs).",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=None,
        help="Number of worker processes for parallel .zst streaming.",
    )
    args = parser.parse_args(argv)

    t0 = time.perf_counter()
    data_dir = resolve_data_dir(args.data_dir)
    summary = build_all_datasets(
        data_dir=data_dir,
        output_dir=args.output_dir,
        max_series=args.max_series,
        workers=args.workers,
    )
    elapsed = round(time.perf_counter() - t0, 2)
    summary["elapsed_sec"] = elapsed
    print(json.dumps(summary, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
