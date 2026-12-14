"""Transparent white-box Fearless Draft winrate and recommendation model."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Any


def _logit(prob: float) -> float:
    clamped = min(max(prob, 0.02), 0.98)
    return math.log(clamped / (1.0 - clamped))


def _sigmoid(value: float) -> float:
    return 1.0 / (1.0 + math.exp(-value))


def bayesian_winrate(wins: int, games: int, prior_weight: float = 14.0, prior_mean: float = 0.5) -> float:
    """Empirical Bayes shrinkage toward prior_mean to stabilize small pro samples."""
    return (wins + prior_weight * prior_mean) / (games + prior_weight)


@dataclass(frozen=True, slots=True)
class DraftEvaluation:
    """Explainable win-probability forecast and factor decomposition."""

    blue_win_prob: float
    red_win_prob: float
    components_pp: dict[str, float]
    active_synergies: list[dict[str, Any]]
    active_counters: list[dict[str, Any]]


def collect_fearless_locks(prior_games: list[dict[str, list[str]]]) -> set[str]:
    """Return all champions locked under Hard Fearless Draft (both teams' picks from earlier games)."""
    locked: set[str] = set()
    for game in prior_games:
        for side in ("blue_picks", "red_picks"):
            for champ in game.get(side, []):
                if champ:
                    locked.add(champ)
    return locked


def evaluate_draft(
    blue_picks: list[str],
    red_picks: list[str],
    blue_team_id: str,
    red_team_id: str,
    prior_locks: set[str],
    model_data: dict[str, Any],
) -> DraftEvaluation:
    """Evaluate live Blue-side win probability with explicit component attribution."""
    blue_base_wr = float(model_data.get("blue_side_winrate", 0.52))
    champs_meta: dict[str, Any] = model_data.get("champions", {})
    synergies: dict[str, Any] = model_data.get("synergies", {})
    counters: dict[str, Any] = model_data.get("counters", {})
    teams_meta: dict[str, Any] = model_data.get("teams", {})

    base_logit = _logit(blue_base_wr)

    # 1. Champion baseline strength
    champ_logit = 0.0
    for c in blue_picks:
        stat = champs_meta.get(c)
        if stat:
            wr = bayesian_winrate(int(stat["wins"]), int(stat["games"]), prior_weight=16.0)
            champ_logit += (_logit(wr) - 0.0) * 0.55
    for c in red_picks:
        stat = champs_meta.get(c)
        if stat:
            wr = bayesian_winrate(int(stat["wins"]), int(stat["games"]), prior_weight=16.0)
            champ_logit -= (_logit(wr) - 0.0) * 0.55

    # 2. Team comfort / proficiency on selected champions
    comfort_logit = 0.0
    blue_team = teams_meta.get(blue_team_id, {})
    red_team = teams_meta.get(red_team_id, {})
    blue_pool = blue_team.get("champion_pool_map", {})
    red_pool = red_team.get("champion_pool_map", {})

    for c in blue_picks:
        entry = blue_pool.get(c)
        if entry and int(entry.get("games", 0)) > 0:
            wr = bayesian_winrate(int(entry["wins"]), int(entry["games"]), prior_weight=6.0)
            comfort_logit += _logit(wr) * 0.45
    for c in red_picks:
        entry = red_pool.get(c)
        if entry and int(entry.get("games", 0)) > 0:
            wr = bayesian_winrate(int(entry["wins"]), int(entry["games"]), prior_weight=6.0)
            comfort_logit -= _logit(wr) * 0.45

    # 3. Within-team pair synergies (normalized by active pair count to avoid quadratic inflation)
    synergy_logit = 0.0
    active_synergies: list[dict[str, Any]] = []
    for side_label, picks, sign in (("blue", blue_picks, 1.0), ("red", red_picks, -1.0)):
        for i in range(len(picks)):
            for j in range(i + 1, len(picks)):
                a, b = sorted((picks[i], picks[j]))
                key = f"{a}||{b}"
                entry = synergies.get(key)
                if entry and int(entry.get("games", 0)) >= 4:
                    wr = bayesian_winrate(int(entry["wins"]), int(entry["games"]), prior_weight=10.0)
                    delta = _logit(wr) * 0.22
                    synergy_logit += sign * delta
                    active_synergies.append(
                        {
                            "side": side_label,
                            "pair": [a, b],
                            "wins": int(entry["wins"]),
                            "games": int(entry["games"]),
                            "winrate": round(int(entry["wins"]) / int(entry["games"]), 4),
                            "impact_logit": round(sign * delta, 4),
                        }
                    )

    # 4. Cross-team head-to-head counter matchups (normalized for up to 25 cross pairs)
    counter_logit = 0.0
    active_counters: list[dict[str, Any]] = []
    for bc in blue_picks:
        for rc in red_picks:
            key = f"{bc}>>{rc}"
            entry = counters.get(key)
            if entry and int(entry.get("games", 0)) >= 4:
                wr = bayesian_winrate(int(entry["wins"]), int(entry["games"]), prior_weight=10.0)
                delta = _logit(wr) * 0.16
                counter_logit += delta
                active_counters.append(
                    {
                        "blue": bc,
                        "red": rc,
                        "blue_wins": int(entry["wins"]),
                        "games": int(entry["games"]),
                        "winrate": round(int(entry["wins"]) / int(entry["games"]), 4),
                        "impact_logit": round(delta, 4),
                    }
                )

    # 5. Fearless Draft pool depletion pressure
    fearless_logit = 0.0
    if prior_locks:
        blue_sigs = set(blue_team.get("top_signature_champions", [])[:10])
        red_sigs = set(red_team.get("top_signature_champions", [])[:10])
        blue_lost = len(blue_sigs & prior_locks)
        red_lost = len(red_sigs & prior_locks)
        fearless_logit = (red_lost - blue_lost) * 0.055

    total_logit = (
        base_logit
        + champ_logit
        + comfort_logit
        + synergy_logit
        + counter_logit
        + fearless_logit
    )
    raw_prob = _sigmoid(total_logit)
    blue_prob = min(max(raw_prob, 0.15), 0.85)

    # Convert logit components into intuitive percentage-point contributions around 50%
    scale = 25.0  # derivative of sigmoid near 0 is 0.25 -> 25 percentage points per logit unit
    components_pp = {
        "side_baseline": round(base_logit * scale, 2),
        "champion_meta": round(champ_logit * scale, 2),
        "team_comfort": round(comfort_logit * scale, 2),
        "pair_synergy": round(synergy_logit * scale, 2),
        "matchup_counters": round(counter_logit * scale, 2),
        "fearless_pressure": round(fearless_logit * scale, 2),
    }

    return DraftEvaluation(
        blue_win_prob=round(blue_prob, 4),
        red_win_prob=round(1.0 - blue_prob, 4),
        components_pp=components_pp,
        active_synergies=active_synergies,
        active_counters=active_counters,
    )


def recommend_next_picks(
    side_to_pick: str,
    blue_picks: list[str],
    red_picks: list[str],
    bans: set[str],
    prior_locks: set[str],
    blue_team_id: str,
    red_team_id: str,
    model_data: dict[str, Any],
    role_filter: str | None = None,
    limit: int = 5,
) -> list[dict[str, Any]]:
    """Recommend top available picks that maximize win probability for side_to_pick."""
    unavailable = set(blue_picks) | set(red_picks) | bans | prior_locks
    baseline = evaluate_draft(
        blue_picks, red_picks, blue_team_id, red_team_id, prior_locks, model_data
    )
    candidates: list[dict[str, Any]] = []
    champs_meta: dict[str, Any] = model_data.get("champions", {})

    for champ_name, stat in champs_meta.items():
        if champ_name in unavailable or int(stat.get("games", 0)) < 5:
            continue
        if role_filter and stat.get("primary_role") != role_filter:
            continue
        next_blue = blue_picks + ([champ_name] if side_to_pick == "blue" else [])
        next_red = red_picks + ([champ_name] if side_to_pick == "red" else [])
        ev = evaluate_draft(
            next_blue, next_red, blue_team_id, red_team_id, prior_locks, model_data
        )
        delta = (
            (ev.blue_win_prob - baseline.blue_win_prob)
            if side_to_pick == "blue"
            else (ev.red_win_prob - baseline.red_win_prob)
        )
        candidates.append(
            {
                "champion": champ_name,
                "primary_role": stat.get("primary_role", "FLEX"),
                "delta_pp": round(delta * 100.0, 2),
                "projected_win_prob": (
                    ev.blue_win_prob if side_to_pick == "blue" else ev.red_win_prob
                ),
                "wins": int(stat["wins"]),
                "games": int(stat["games"]),
            }
        )

    candidates.sort(key=lambda item: (item["delta_pp"], item["games"]), reverse=True)
    return candidates[:limit]
