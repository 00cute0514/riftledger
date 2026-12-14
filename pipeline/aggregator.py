"""Parallel GRID LoL corpus aggregator producing static aggregate JSON for RiftLedger."""

from __future__ import annotations

import collections
import concurrent.futures
import csv
from dataclasses import dataclass, field
import json
import os
from pathlib import Path
from typing import Any

from pipeline.config import CLOUD9_TEAM_ID, GOLD_SNAPSHOT_MINUTES, ROLES
from pipeline.parser import ParsedGame, SeriesParseResult, parse_series_file


@dataclass(slots=True)
class _PlayerChampAcc:
    games: int = 0
    wins: int = 0
    kills: int = 0
    deaths: int = 0
    assists: int = 0
    gd14: list[int] = field(default_factory=list)
    refs: list[str] = field(default_factory=list)


@dataclass(slots=True)
class _PlayerAcc:
    player_id: str
    name: str
    roles: collections.Counter[str] = field(default_factory=collections.Counter)
    games: int = 0
    wins: int = 0
    kills: int = 0
    deaths: int = 0
    assists: int = 0
    dpm_sum: float = 0.0
    vision_sum: float = 0.0
    kp_sum: float = 0.0
    champions: dict[str, _PlayerChampAcc] = field(default_factory=dict)


def _parse_worker(args: tuple[str, str, dict[str, str]]) -> SeriesParseResult:
    zst_path_str, series_id, meta_series = args
    return parse_series_file(Path(zst_path_str), series_id=series_id, meta_series=meta_series)


def _safe_rate(num: int, den: int) -> float:
    return round(num / den, 4) if den > 0 else 0.0


def _safe_avg(values: list[float | int]) -> float | None:
    if not values:
        return None
    return round(sum(values) / len(values), 1)


def _infer_region(events: set[str]) -> str:
    joined = " ".join(events).upper()
    if "LCS" in joined or "LTA NORTH" in joined:
        return "NA / LCS"
    if "LTA SOUTH" in joined:
        return "LTA South"
    if "LCK" in joined:
        return "KR / LCK"
    if "LEC" in joined:
        return "EMEA / LEC"
    return "International"


def _team_slice_metrics(
    team_id: str,
    games_subset: list[ParsedGame],
    max_early_kills: int = 60,
) -> dict[str, Any]:
    """Compute full macro, objective, gold-timeline, and jungle-path metrics for a game slice."""
    total = len(games_subset)
    if total == 0:
        return {
            "games": 0,
            "wins": 0,
            "winrate": 0.0,
            "avg_duration_sec": 0.0,
            "avg_kills": 0.0,
            "avg_deaths": 0.0,
            "first_blood_rate": 0.0,
            "first_tower_rate": 0.0,
            "first_dragon_rate": 0.0,
            "first_voidgrub_rate": 0.0,
            "first_herald_rate": 0.0,
            "first_baron_rate": 0.0,
            "first_atakhan_rate": 0.0,
            "avg_voidgrubs": 0.0,
            "voidgrub_3plus_rate": 0.0,
            "voidgrub_3plus_games": 0,
            "voidgrub_3plus_wins": 0,
            "first_dragon_games": 0,
            "first_dragon_wins": 0,
            "avg_first_scuttle_sec": None,
            "top_scuttle_count": 0,
            "bot_scuttle_count": 0,
            "scuttle_sample": 0,
            "top_scuttle_rate": 0.0,
            "top_start_count": 0,
            "bot_start_count": 0,
            "start_sample": 0,
            "top_start_rate": 0.0,
            "avg_first_voidgrub_sec": None,
            "avg_first_dragon_sec": None,
            "avg_first_herald_sec": None,
            "avg_first_baron_sec": None,
            "avg_baron_power_play": None,
            "plates_avg": {"top": 0.0, "mid": 0.0, "bot": 0.0},
            "gold_timeline": [{"min": m, "gd": 0.0, "n": 0} for m in GOLD_SNAPSHOT_MINUTES],
            "jungle_path_blue": [],
            "jungle_path_red": [],
            "early_kill_points": [],
        }

    wins = 0
    durations: list[int] = []
    kills_list: list[int] = []
    deaths_list: list[int] = []
    fb_cnt = ft_cnt = fd_cnt = fvg_cnt = fhr_cnt = fbr_cnt = fat_cnt = 0
    vg_totals: list[int] = []
    vg3_games = vg3_wins = 0
    fd_wins = 0
    top_scuttle = bot_scuttle = 0
    scuttle_secs: list[int] = []
    top_start = bot_start = 0
    fvg_secs: list[int] = []
    fdr_secs: list[int] = []
    fhr_secs: list[int] = []
    fbr_secs: list[int] = []
    bpp_vals: list[float] = []
    p_top: list[int] = []
    p_mid: list[int] = []
    p_bot: list[int] = []

    gold_diffs: dict[int, list[int]] = {m: [] for m in GOLD_SNAPSHOT_MINUTES}
    # side -> sec_mid -> [sum_x, sum_y, cnt]
    jpath_acc: dict[str, dict[int, list[float]]] = {"blue": {}, "red": {}}
    early_kills: list[dict[str, Any]] = []

    for g in games_subset:
        tr = g.teams[team_id]
        opp_id = next(tid for tid in g.teams if tid != team_id)
        opp = g.teams[opp_id]

        if tr.won:
            wins += 1
        durations.append(g.duration_sec)
        kills_list.append(tr.kills)
        deaths_list.append(tr.deaths)

        if tr.first_blood:
            fb_cnt += 1
        if tr.first_tower:
            ft_cnt += 1
        if tr.first_dragon:
            fd_cnt += 1
            if tr.won:
                fd_wins += 1
            if tr.first_dragon_sec is not None:
                fdr_secs.append(tr.first_dragon_sec)
        if tr.first_voidgrub:
            fvg_cnt += 1
            if tr.first_voidgrub_sec is not None:
                fvg_secs.append(tr.first_voidgrub_sec)
        if tr.first_herald:
            fhr_cnt += 1
            if tr.first_herald_sec is not None:
                fhr_secs.append(tr.first_herald_sec)
        if tr.first_baron:
            fbr_cnt += 1
            if tr.first_baron_sec is not None:
                fbr_secs.append(tr.first_baron_sec)
        if tr.first_atakhan:
            fat_cnt += 1

        vg_totals.append(tr.voidgrubs)
        if tr.voidgrubs >= 3:
            vg3_games += 1
            if tr.won:
                vg3_wins += 1

        if tr.first_scuttle_side == "top":
            top_scuttle += 1
            if tr.first_scuttle_sec is not None:
                scuttle_secs.append(tr.first_scuttle_sec)
        elif tr.first_scuttle_side == "bot":
            bot_scuttle += 1
            if tr.first_scuttle_sec is not None:
                scuttle_secs.append(tr.first_scuttle_sec)

        if tr.jungle_start_side == "top":
            top_start += 1
        elif tr.jungle_start_side == "bot":
            bot_start += 1

        if tr.baron_power_play_avg is not None:
            bpp_vals.append(tr.baron_power_play_avg)

        p_top.append(tr.plates_top)
        p_mid.append(tr.plates_mid)
        p_bot.append(tr.plates_bot)

        for minute in GOLD_SNAPSHOT_MINUTES:
            if minute in tr.gold_at and minute in opp.gold_at:
                gold_diffs[minute].append(tr.gold_at[minute] - opp.gold_at[minute])

        side_key = "blue" if tr.side == "blue" else "red"
        for sec_mid, px, py in tr.jungle_path:
            bucket = jpath_acc[side_key].get(sec_mid)
            if bucket is None:
                jpath_acc[side_key][sec_mid] = [px, py, 1.0]
            else:
                bucket[0] += px
                bucket[1] += py
                bucket[2] += 1.0

        for ek in tr.early_kills:
            early_kills.append(
                {
                    "x": ek["x"],
                    "y": ek["y"],
                    "sec": ek["sec"],
                    "side": side_key,
                    "first_blood": ek["first_blood"],
                    "series_id": g.series_id,
                    "game_number": g.game_number,
                    "opponent": opp.team_name,
                    "won": tr.won,
                }
            )

    def _build_path(target_side: str) -> list[dict[str, Any]]:
        pts: list[dict[str, Any]] = []
        for bucket_sec in sorted(jpath_acc[target_side].keys()):
            sx, sy, cnt = jpath_acc[target_side][bucket_sec]
            if cnt >= 1:
                pts.append(
                    {
                        "sec": bucket_sec,
                        "x": round(sx / cnt, 1),
                        "y": round(sy / cnt, 1),
                        "n": int(cnt),
                    }
                )
        return pts

    scuttle_sample = top_scuttle + bot_scuttle
    start_sample = top_start + bot_start

    # Keep up to max_early_kills most recent early kills for crisp tactical map rendering
    early_kills_trimmed = early_kills[-max_early_kills:] if max_early_kills > 0 else []

    return {
        "games": total,
        "wins": wins,
        "winrate": _safe_rate(wins, total),
        "avg_duration_sec": round(sum(durations) / total, 1),
        "avg_kills": round(sum(kills_list) / total, 2),
        "avg_deaths": round(sum(deaths_list) / total, 2),
        "first_blood_rate": _safe_rate(fb_cnt, total),
        "first_tower_rate": _safe_rate(ft_cnt, total),
        "first_dragon_rate": _safe_rate(fd_cnt, total),
        "first_voidgrub_rate": _safe_rate(fvg_cnt, total),
        "first_herald_rate": _safe_rate(fhr_cnt, total),
        "first_baron_rate": _safe_rate(fbr_cnt, total),
        "first_atakhan_rate": _safe_rate(fat_cnt, total),
        "avg_voidgrubs": round(sum(vg_totals) / total, 2),
        "voidgrub_3plus_rate": _safe_rate(vg3_games, total),
        "voidgrub_3plus_games": vg3_games,
        "voidgrub_3plus_wins": vg3_wins,
        "first_dragon_games": fd_cnt,
        "first_dragon_wins": fd_wins,
        "avg_first_scuttle_sec": _safe_avg(scuttle_secs),
        "top_scuttle_count": top_scuttle,
        "bot_scuttle_count": bot_scuttle,
        "scuttle_sample": scuttle_sample,
        "top_scuttle_rate": _safe_rate(top_scuttle, scuttle_sample),
        "top_start_count": top_start,
        "bot_start_count": bot_start,
        "start_sample": start_sample,
        "top_start_rate": _safe_rate(top_start, start_sample),
        "avg_first_voidgrub_sec": _safe_avg(fvg_secs),
        "avg_first_dragon_sec": _safe_avg(fdr_secs),
        "avg_first_herald_sec": _safe_avg(fhr_secs),
        "avg_first_baron_sec": _safe_avg(fbr_secs),
        "avg_baron_power_play": _safe_avg(bpp_vals),
        "plates_avg": {
            "top": round(sum(p_top) / total, 2),
            "mid": round(sum(p_mid) / total, 2),
            "bot": round(sum(p_bot) / total, 2),
        },
        "gold_timeline": [
            {
                "min": m,
                "gd": round(sum(gold_diffs[m]) / len(gold_diffs[m]), 1) if gold_diffs[m] else 0.0,
                "n": len(gold_diffs[m]),
            }
            for m in GOLD_SNAPSHOT_MINUTES
        ],
        "jungle_path_blue": _build_path("blue"),
        "jungle_path_red": _build_path("red"),
        "early_kill_points": early_kills_trimmed,
    }


def _gd14_for_team(game: ParsedGame, team_id: str) -> int | None:
    tr = game.teams[team_id]
    opp_id = next(tid for tid in game.teams if tid != team_id)
    opp = game.teams[opp_id]
    if 14 in tr.gold_at and 14 in opp.gold_at:
        return tr.gold_at[14] - opp.gold_at[14]
    return None


def _build_how_to_win(
    team_name: str,
    all_metrics: dict[str, Any],
    blue_metrics: dict[str, Any],
    red_metrics: dict[str, Any],
    draft_to_macro: list[dict[str, Any]],
    target_bans: list[dict[str, Any]],
    fearless_by_game: list[dict[str, Any]],
    team_games: list[ParsedGame],
    team_id: str,
) -> list[dict[str, Any]]:
    """Generate deterministic, evidence-cited 'How to Win' counter insights from real metrics."""
    insights: list[dict[str, Any]] = []
    total_n = int(all_metrics["games"])
    if total_n == 0:
        return insights

    def _prov(subset: list[ParsedGame], limit: int = 4) -> list[dict[str, Any]]:
        out: list[dict[str, Any]] = []
        for g in subset[-limit:]:
            tr = g.teams[team_id]
            opp = next(t for tid, t in g.teams.items() if tid != team_id)
            out.append(
                {
                    "series_id": g.series_id,
                    "game_number": g.game_number,
                    "event": g.event,
                    "patch": g.patch,
                    "opponent": opp.team_name,
                    "side": tr.side,
                    "won": tr.won,
                    "gd14": _gd14_for_team(g, team_id),
                }
            )
        return out

    # 1. Side selection asymmetry
    b_n, r_n = blue_metrics["games"], red_metrics["games"]
    if b_n >= 5 and r_n >= 5:
        b_wr = blue_metrics["winrate"]
        r_wr = red_metrics["winrate"]
        diff_pp = round((b_wr - r_wr) * 100.0, 1)
        if abs(diff_pp) >= 5.0:
            weak_side = "red" if b_wr > r_wr else "blue"
            weak_m = red_metrics if weak_side == "red" else blue_metrics
            strong_m = blue_metrics if weak_side == "red" else red_metrics
            weak_games = [g for g in team_games if g.teams[team_id].side == weak_side]
            insights.append(
                {
                    "id": "side-asymmetry",
                    "category": "SIDE_SELECTION",
                    "priority": "HIGH" if abs(diff_pp) >= 10.0 else "MEDIUM",
                    "headline": f"Force {team_name} onto {weak_side.title()} Side ({weak_m['winrate'] * 100:.1f}% WR)",
                    "detail": (
                        f"{team_name} wins {strong_m['winrate'] * 100:.1f}% on "
                        f"{'Blue' if weak_side == 'red' else 'Red'} ({strong_m['wins']}/{strong_m['games']}) "
                        f"but drops to {weak_m['winrate'] * 100:.1f}% on {weak_side.title()} "
                        f"({weak_m['wins']}/{weak_m['games']}, {abs(diff_pp):.1f} pp swing)."
                    ),
                    "sample_n": weak_m["games"],
                    "sample_total": total_n,
                    "provenance": _prov(weak_games),
                }
            )

    # 2. High-impact Draft-to-Macro denial
    sig_positive = [
        d for d in draft_to_macro if d["games"] >= 4 and (d["winrate"] >= 0.58 or d["gd14_delta"] >= 500)
    ]
    if sig_positive:
        top_sig = max(sig_positive, key=lambda d: (d["winrate"] * 100 + d["gd14_delta"] / 40.0))
        insights.append(
            {
                "id": f"deny-{top_sig['champion'].lower().replace(' ', '-')}",
                "category": "DRAFT_DENIAL",
                "priority": "HIGH",
                "headline": f"Deny or Counter {top_sig['champion']} ({top_sig['wins']}/{top_sig['games']} wins)",
                "detail": (
                    f"When {team_name} locks {top_sig['champion']} ({top_sig['games']}/{total_n} games), "
                    f"their 14m gold diff shifts {top_sig['gd14_delta']:+.0f}g "
                    f"(to {top_sig['gd14']:+.0f}g) and Voidgrub control shifts "
                    f"{top_sig['voidgrub_delta'] * 100:+.1f} pp."
                ),
                "sample_n": top_sig["games"],
                "sample_total": total_n,
                "provenance": top_sig["provenance"][:4],
            }
        )

    # 3. Early jungle pathing & scuttle bias
    sc_n = int(all_metrics["scuttle_sample"])
    if sc_n >= 6:
        top_sc_rate = float(all_metrics["top_scuttle_rate"])
        bias_side = "Top-river" if top_sc_rate >= 0.5 else "Bot-river"
        bias_rate = top_sc_rate if top_sc_rate >= 0.5 else (1.0 - top_sc_rate)
        bias_cnt = all_metrics["top_scuttle_count"] if top_sc_rate >= 0.5 else all_metrics["bot_scuttle_count"]
        opp_lane = "Bot" if bias_side == "Top-river" else "Top"
        avg_sc_sec = all_metrics["avg_first_scuttle_sec"]
        sc_time = f"{int(avg_sc_sec // 60)}:{int(avg_sc_sec % 60):02d}" if avg_sc_sec else "3:35"
        sc_games = [
            g for g in team_games if g.teams[team_id].first_scuttle_side == ("top" if top_sc_rate >= 0.5 else "bot")
        ]
        insights.append(
            {
                "id": "jungle-path-exploit",
                "category": "JUNGLE_PATHING",
                "priority": "HIGH" if bias_rate >= 0.62 else "MEDIUM",
                "headline": f"Anticipate {bias_side} First Scuttle ({bias_rate * 100:.0f}% bias @ {sc_time})",
                "detail": (
                    f"{team_name}'s jungler secures {bias_side} first scuttle in {bias_cnt}/{sc_n} "
                    f"contested openings (avg {sc_time}). Pre-ward river entrance at 3:10 or punish "
                    f"weak-side {opp_lane} lane during their clear."
                ),
                "sample_n": sc_n,
                "sample_total": total_n,
                "provenance": _prov(sc_games),
            }
        )

    # 4. Objective trade window (Voidgrubs vs First Dragon)
    vg_rate = float(all_metrics["first_voidgrub_rate"])
    dr_rate = float(all_metrics["first_dragon_rate"])
    vg3_g = int(all_metrics["voidgrub_3plus_games"])
    vg3_w = int(all_metrics["voidgrub_3plus_wins"])
    fd_g = int(all_metrics["first_dragon_games"])
    fd_w = int(all_metrics["first_dragon_wins"])
    if total_n >= 6:
        if vg_rate >= dr_rate:
            vg3_wr = _safe_rate(vg3_w, vg3_g) * 100.0
            vg_games = [g for g in team_games if g.teams[team_id].voidgrubs >= 3]
            insights.append(
                {
                    "id": "objective-voidgrub-contest",
                    "category": "OBJECTIVE_SETUP",
                    "priority": "HIGH" if vg_rate >= 0.55 else "MEDIUM",
                    "headline": f"Contest 8m Voidgrub Spawn ({vg_rate * 100:.1f}% first-grub priority)",
                    "detail": (
                        f"{team_name} prioritizes Voidgrubs ({vg_rate * 100:.1f}%) over First Dragon "
                        f"({dr_rate * 100:.1f}%) across {total_n} games. When they take 3+ Grubs, "
                        f"they convert {vg3_wr:.1f}% of games ({vg3_w}/{vg3_g}). Trade bot plates or contest with top TP."
                    ),
                    "sample_n": vg3_g if vg3_g > 0 else total_n,
                    "sample_total": total_n,
                    "provenance": _prov(vg_games if vg_games else team_games),
                }
            )
        else:
            fd_wr = _safe_rate(fd_w, fd_g) * 100.0
            fd_games = [g for g in team_games if g.teams[team_id].first_dragon]
            insights.append(
                {
                    "id": "objective-dragon-contest",
                    "category": "OBJECTIVE_SETUP",
                    "priority": "HIGH" if dr_rate >= 0.55 else "MEDIUM",
                    "headline": f"Break Early Dragon Stacking ({dr_rate * 100:.1f}% First Dragon rate)",
                    "detail": (
                        f"{team_name} secures First Dragon in {fd_g}/{total_n} games and converts "
                        f"{fd_wr:.1f}% ({fd_w}/{fd_g}) when ahead on drakes. Punish bot recall timers "
                        f"or trade Top Voidgrubs + Rift Herald for turret plates."
                    ),
                    "sample_n": fd_g if fd_g > 0 else total_n,
                    "sample_total": total_n,
                    "provenance": _prov(fd_games if fd_games else team_games),
                }
            )

    # 5. Fearless Series Game 3+ depth insight
    g12 = [f for f in fearless_by_game if f["game_number"] in (1, 2)]
    g35 = [f for f in fearless_by_game if f["game_number"] >= 3]
    g12_n = sum(f["games"] for f in g12)
    g12_w = sum(f["wins"] for f in g12)
    g35_n = sum(f["games"] for f in g35)
    g35_w = sum(f["wins"] for f in g35)
    if g12_n >= 5 and g35_n >= 4:
        wr12 = _safe_rate(g12_w, g12_n) * 100.0
        wr35 = _safe_rate(g35_w, g35_n) * 100.0
        delta = round(wr35 - wr12, 1)
        late_games = [g for g in team_games if g.game_number >= 3]
        if delta <= -4.0:
            headline = f"Stretch Bo5 into Game 3+ Fearless Pool ({wr35:.1f}% late-series WR)"
            detail = (
                f"{team_name} drops {abs(delta):.1f} pp once Fearless bans stack in Games 3–5 "
                f"({g35_w}/{g35_n}, {wr35:.1f}% vs {wr12:.1f}% in Games 1–2). Pinch comfort picks early."
            )
        else:
            headline = f"Close Early — Strong Game 3+ Fearless Adaptation ({wr35:.1f}% WR)"
            detail = (
                f"{team_name} sustains {wr35:.1f}% WR in Games 3–5 ({g35_w}/{g35_n}, "
                f"{delta:+.1f} pp vs Games 1–2). Protect core comfort picks in Game 1–2 rather than trading deep pools."
            )
        insights.append(
            {
                "id": "fearless-series-depth",
                "category": "FEARLESS_POOL",
                "priority": "MEDIUM",
                "headline": headline,
                "detail": detail,
                "sample_n": g35_n,
                "sample_total": total_n,
                "provenance": _prov(late_games),
            }
        )

    # 6. Target ban magnet
    if target_bans:
        top_ban = target_bans[0]
        if top_ban["bans"] >= 4:
            insights.append(
                {
                    "id": "respect-ban-magnet",
                    "category": "BAN_PRESSURE",
                    "priority": "MEDIUM",
                    "headline": f"Respect-Ban Radar: {top_ban['champion']} ({top_ban['bans']}/{total_n} banned against)",
                    "detail": (
                        f"Opponents ban {top_ban['champion']} against {team_name} in "
                        f"{top_ban['rate'] * 100:.1f}% of games ({top_ban['bans']}/{total_n}); when left open, "
                        f"{team_name} picked it {top_ban['games_played_when_open']} times "
                        f"({top_ban['wins_when_open']}/{top_ban['games_played_when_open']} wins)."
                    ),
                    "sample_n": top_ban["bans"],
                    "sample_total": total_n,
                    "provenance": _prov(team_games[-4:]),
                }
            )

    return insights


def aggregate_games(
    parsed_games: list[ParsedGame],
    hygiene_stats: dict[str, int],
    canonical_team_names: dict[str, str],
) -> tuple[dict[str, Any], dict[str, Any], dict[str, Any]]:
    """Aggregate all valid ParsedGame records into overview, draft_model, and scouting_teams."""
    # Sort chronologically for deterministic recent slices
    games = sorted(parsed_games, key=lambda gm: (gm.started_at, gm.series_id, gm.game_number))
    total_games = len(games)

    blue_wins = 0
    patches_counter: collections.Counter[str] = collections.Counter()
    events_counter: collections.Counter[str] = collections.Counter()
    dates: list[str] = []

    # Champion-level global accumulators
    champ_games: collections.Counter[str] = collections.Counter()
    champ_wins: collections.Counter[str] = collections.Counter()
    champ_bans: collections.Counter[str] = collections.Counter()
    champ_roles: dict[str, collections.Counter[str]] = collections.defaultdict(collections.Counter)
    champ_gd14: dict[str, list[int]] = collections.defaultdict(list)
    champ_fvg: collections.Counter[str] = collections.Counter()
    champ_fdr: collections.Counter[str] = collections.Counter()
    champ_provenance: dict[str, list[dict[str, Any]]] = collections.defaultdict(list)

    # Synergy & Counter pair accumulators
    syn_games: collections.Counter[str] = collections.Counter()
    syn_wins: collections.Counter[str] = collections.Counter()
    syn_prov: dict[str, list[str]] = collections.defaultdict(list)

    cnt_games: collections.Counter[str] = collections.Counter()
    cnt_wins: collections.Counter[str] = collections.Counter()
    cnt_prov: dict[str, list[str]] = collections.defaultdict(list)

    # Fearless global by game_number 1..5
    fg_games: collections.Counter[int] = collections.Counter()
    fg_blue_wins: collections.Counter[int] = collections.Counter()
    fg_durations: dict[int, list[int]] = collections.defaultdict(list)
    fg_champs: dict[int, collections.Counter[str]] = collections.defaultdict(collections.Counter)

    # Per-team collections
    team_games_map: dict[str, list[ParsedGame]] = collections.defaultdict(list)
    team_events_map: dict[str, set[str]] = collections.defaultdict(set)
    team_series_map: dict[str, set[str]] = collections.defaultdict(set)
    series_games_map: dict[str, list[ParsedGame]] = collections.defaultdict(list)

    for g in games:
        if g.patch:
            patches_counter[g.patch] += 1
        if g.event:
            events_counter[g.event] += 1
        if g.started_at:
            dates.append(g.started_at[:10])
        series_games_map[g.series_id].append(g)

        gnum = min(max(g.game_number, 1), 5)
        fg_games[gnum] += 1
        fg_durations[gnum].append(g.duration_sec)

        # Bans from draftActions
        seen_bans: set[str] = set()
        for act in g.draft_actions:
            if act.action_type == "ban" and act.champion not in seen_bans:
                seen_bans.add(act.champion)
                champ_bans[act.champion] += 1

        blue_rec = None
        red_rec = None
        for tid, tr in g.teams.items():
            team_games_map[tid].append(g)
            if g.event:
                team_events_map[tid].add(g.event)
            team_series_map[tid].add(g.series_id)
            if tr.side == "blue":
                blue_rec = tr
                if tr.won:
                    blue_wins += 1
                    fg_blue_wins[gnum] += 1
            else:
                red_rec = tr

            gd14 = _gd14_for_team(g, tid)
            team_champs: list[str] = []
            for pl in tr.players:
                cname = pl.champion
                team_champs.append(cname)
                champ_games[cname] += 1
                if tr.won:
                    champ_wins[cname] += 1
                champ_roles[cname][pl.role] += 1
                fg_champs[gnum][cname] += 1
                if gd14 is not None:
                    champ_gd14[cname].append(gd14)
                if tr.first_voidgrub:
                    champ_fvg[cname] += 1
                if tr.first_dragon:
                    champ_fdr[cname] += 1
                if len(champ_provenance[cname]) < 6:
                    champ_provenance[cname].append(
                        {
                            "series_id": g.series_id,
                            "game_number": g.game_number,
                            "team": canonical_team_names.get(tid, tr.team_name),
                            "player": pl.player_name,
                            "role": pl.role,
                            "patch": g.patch,
                            "won": tr.won,
                        }
                    )

            # Same-team pair synergies
            uniq_team_champs = sorted(set(team_champs))
            for i in range(len(uniq_team_champs)):
                for j in range(i + 1, len(uniq_team_champs)):
                    pair_key = f"{uniq_team_champs[i]}||{uniq_team_champs[j]}"
                    syn_games[pair_key] += 1
                    if tr.won:
                        syn_wins[pair_key] += 1
                    if len(syn_prov[pair_key]) < 4:
                        syn_prov[pair_key].append(f"{g.series_id}#G{g.game_number}")

        # Cross-team counter matchups (blue vs red, stored in both directions)
        if blue_rec and red_rec:
            b_champs = [p.champion for p in blue_rec.players]
            r_champs = [p.champion for p in red_rec.players]
            for bc in b_champs:
                for rc in r_champs:
                    if bc == rc:
                        continue
                    k_br = f"{bc}>>{rc}"
                    k_rb = f"{rc}>>{bc}"
                    cnt_games[k_br] += 1
                    cnt_games[k_rb] += 1
                    if blue_rec.won:
                        cnt_wins[k_br] += 1
                    else:
                        cnt_wins[k_rb] += 1
                    ref = f"{g.series_id}#G{g.game_number}"
                    if len(cnt_prov[k_br]) < 4:
                        cnt_prov[k_br].append(ref)
                        cnt_prov[k_rb].append(ref)

    blue_side_winrate = _safe_rate(blue_wins, total_games)

    # Build champions table
    champions_out: dict[str, Any] = {}
    all_champ_names = sorted(set(champ_games.keys()) | set(champ_bans.keys()))
    for cname in all_champ_names:
        cg = champ_games[cname]
        cw = champ_wins[cname]
        cb = champ_bans[cname]
        role_counts = dict(champ_roles[cname])
        primary_role = (
            champ_roles[cname].most_common(1)[0][0] if champ_roles[cname] else "MID"
        )
        champions_out[cname] = {
            "name": cname,
            "games": cg,
            "wins": cw,
            "bans": cb,
            "winrate": _safe_rate(cw, cg),
            "presence_rate": _safe_rate(cg + cb, total_games),
            "primary_role": primary_role,
            "roles": role_counts,
            "avg_gd14": _safe_avg(champ_gd14[cname]) or 0.0,
            "first_voidgrub_rate": _safe_rate(champ_fvg[cname], cg),
            "first_dragon_rate": _safe_rate(champ_fdr[cname], cg),
            "provenance": champ_provenance[cname],
        }

    # Compact synergies & counters (sample >= 4 for statistical reliability)
    synergies_out = {
        k: {
            "wins": syn_wins[k],
            "games": n,
            "refs": syn_prov[k][:2],
        }
        for k, n in syn_games.items()
        if n >= 4
    }
    counters_out = {
        k: {
            "wins": cnt_wins[k],
            "games": n,
            "refs": cnt_prov[k][:2],
        }
        for k, n in cnt_games.items()
        if n >= 4
    }

    # Build per-team scouting profiles & draft comfort maps
    scouting_teams: dict[str, Any] = {}
    draft_teams: dict[str, Any] = {}
    teams_index: list[dict[str, Any]] = []

    for tid, tgames in sorted(team_games_map.items(), key=lambda kv: len(kv[1]), reverse=True):
        tname = canonical_team_names.get(tid) or tgames[-1].teams[tid].team_name
        region = _infer_region(team_events_map[tid])

        all_m = _team_slice_metrics(tid, tgames)
        blue_m = _team_slice_metrics(tid, [g for g in tgames if g.teams[tid].side == "blue"])
        red_m = _team_slice_metrics(tid, [g for g in tgames if g.teams[tid].side == "red"])

        # Top patches for this team (patches with >= 2 games)
        team_patch_groups: dict[str, list[ParsedGame]] = collections.defaultdict(list)
        for g in tgames:
            if g.patch:
                team_patch_groups[g.patch].append(g)
        by_patch: dict[str, Any] = {}
        for patch_name, p_games in sorted(
            team_patch_groups.items(),
            key=lambda kv: tuple(int(x) if x.isdigit() else 0 for x in kv[0].split(".")),
            reverse=True,
        ):
            if len(p_games) >= 2:
                by_patch[patch_name] = _team_slice_metrics(tid, p_games, max_early_kills=25)

        # Fearless by game number 1..5
        fearless_by_game: list[dict[str, Any]] = []
        for gnum in range(1, 6):
            sub = [g for g in tgames if g.game_number == gnum]
            if not sub:
                continue
            uniq = {p.champion for g in sub for p in g.teams[tid].players}
            w = sum(1 for g in sub if g.teams[tid].won)
            fearless_by_game.append(
                {
                    "game_number": gnum,
                    "games": len(sub),
                    "wins": w,
                    "winrate": _safe_rate(w, len(sub)),
                    "unique_champions": len(uniq),
                }
            )

        # Player & Champion pool aggregation
        player_acc: dict[str, _PlayerAcc] = {}
        team_champ_games: dict[str, list[ParsedGame]] = collections.defaultdict(list)
        bans_against_team: collections.Counter[str] = collections.Counter()
        bans_by_team: collections.Counter[str] = collections.Counter()

        for g in tgames:
            tr = g.teams[tid]
            for act in g.draft_actions:
                if act.action_type == "ban":
                    if act.team_id == tid:
                        bans_by_team[act.champion] += 1
                    else:
                        bans_against_team[act.champion] += 1

            gd14 = _gd14_for_team(g, tid)
            for pl in tr.players:
                team_champ_games[pl.champion].append(g)
                pa = player_acc.get(pl.player_id)
                if pa is None:
                    pa = _PlayerAcc(player_id=pl.player_id, name=pl.player_name)
                    player_acc[pl.player_id] = pa
                pa.name = pl.player_name
                pa.roles[pl.role] += 1
                pa.games += 1
                if tr.won:
                    pa.wins += 1
                pa.kills += pl.kills
                pa.deaths += pl.deaths
                pa.assists += pl.assists
                pa.dpm_sum += pl.damage_per_minute
                pa.vision_sum += pl.vision_score
                pa.kp_sum += pl.kill_participation
                cs = pa.champions.get(pl.champion)
                if cs is None:
                    cs = _PlayerChampAcc()
                    pa.champions[pl.champion] = cs
                cs.games += 1
                if tr.won:
                    cs.wins += 1
                cs.kills += pl.kills
                cs.deaths += pl.deaths
                cs.assists += pl.assists
                if gd14 is not None:
                    cs.gd14.append(gd14)
                if len(cs.refs) < 4:
                    cs.refs.append(f"{g.series_id}#G{g.game_number}")

        players_out: list[dict[str, Any]] = []
        for pa in sorted(player_acc.values(), key=lambda x: x.games, reverse=True)[:8]:
            n = pa.games
            primary_role = pa.roles.most_common(1)[0][0] if pa.roles else "MID"
            kda = round((pa.kills + pa.assists) / max(pa.deaths, 1), 2)
            champs_list = []
            for cname, cs in sorted(pa.champions.items(), key=lambda kv: (kv[1].games, kv[1].wins), reverse=True)[:8]:
                champs_list.append(
                    {
                        "champion": cname,
                        "games": cs.games,
                        "wins": cs.wins,
                        "winrate": _safe_rate(cs.wins, cs.games),
                        "kda": round((cs.kills + cs.assists) / max(cs.deaths, 1), 2),
                        "avg_gd14": _safe_avg(cs.gd14) or 0.0,
                        "refs": cs.refs,
                    }
                )
            players_out.append(
                {
                    "player_id": pa.player_id,
                    "name": pa.name,
                    "primary_role": primary_role,
                    "games": n,
                    "wins": pa.wins,
                    "winrate": _safe_rate(pa.wins, n),
                    "kda": kda,
                    "avg_dpm": round(pa.dpm_sum / n, 1),
                    "avg_vision": round(pa.vision_sum / n, 1),
                    "avg_kp": round(pa.kp_sum / n, 1),
                    "champions": champs_list,
                }
            )

        # Sort top 5 players into canonical role order for clean roster display
        role_order = {r: idx for idx, r in enumerate(ROLES)}
        top5 = sorted(players_out[:5], key=lambda p: role_order.get(p["primary_role"], 99))
        players_out = top5 + players_out[5:]

        # Draft-to-Macro linkage for team's top signature picks
        baseline_gd14 = next((pt["gd"] for pt in all_m["gold_timeline"] if pt["min"] == 14), 0.0)
        baseline_vg = float(all_m["first_voidgrub_rate"])
        baseline_dr = float(all_m["first_dragon_rate"])
        baseline_top_sc = float(all_m["top_scuttle_rate"])

        draft_to_macro: list[dict[str, Any]] = []
        champ_pool_map: dict[str, dict[str, Any]] = {}

        for cname, c_games in sorted(team_champ_games.items(), key=lambda kv: len(kv[1]), reverse=True):
            cn = len(c_games)
            cw = sum(1 for g in c_games if g.teams[tid].won)
            c_gd14s = [v for g in c_games if (v := _gd14_for_team(g, tid)) is not None]
            avg_c_gd14 = _safe_avg(c_gd14s) or 0.0
            champ_pool_map[cname] = {
                "games": cn,
                "wins": cw,
                "winrate": _safe_rate(cw, cn),
                "avg_gd14": avg_c_gd14,
            }
            if cn >= 3 and len(draft_to_macro) < 10:
                c_vg = _safe_rate(sum(1 for g in c_games if g.teams[tid].first_voidgrub), cn)
                c_dr = _safe_rate(sum(1 for g in c_games if g.teams[tid].first_dragon), cn)
                sc_top = sum(1 for g in c_games if g.teams[tid].first_scuttle_side == "top")
                sc_bot = sum(1 for g in c_games if g.teams[tid].first_scuttle_side == "bot")
                c_top_sc = _safe_rate(sc_top, sc_top + sc_bot)
                role_c = collections.Counter(
                    p.role for g in c_games for p in g.teams[tid].players if p.champion == cname
                )
                prov = []
                for g in c_games[-6:]:
                    opp = next(t for otid, t in g.teams.items() if otid != tid)
                    prov.append(
                        {
                            "series_id": g.series_id,
                            "game_number": g.game_number,
                            "event": g.event,
                            "patch": g.patch,
                            "opponent": canonical_team_names.get(opp.team_id, opp.team_name),
                            "side": g.teams[tid].side,
                            "won": g.teams[tid].won,
                            "gd14": _gd14_for_team(g, tid),
                        }
                    )
                draft_to_macro.append(
                    {
                        "champion": cname,
                        "role": role_c.most_common(1)[0][0] if role_c else "MID",
                        "games": cn,
                        "total_team_games": len(tgames),
                        "wins": cw,
                        "winrate": _safe_rate(cw, cn),
                        "gd14": avg_c_gd14,
                        "baseline_gd14": baseline_gd14,
                        "gd14_delta": round(avg_c_gd14 - baseline_gd14, 1),
                        "voidgrub_rate": c_vg,
                        "baseline_voidgrub_rate": baseline_vg,
                        "voidgrub_delta": round(c_vg - baseline_vg, 4),
                        "first_dragon_rate": c_dr,
                        "baseline_first_dragon_rate": baseline_dr,
                        "dragon_delta": round(c_dr - baseline_dr, 4),
                        "top_scuttle_rate": c_top_sc,
                        "baseline_top_scuttle_rate": baseline_top_sc,
                        "provenance": prov,
                    }
                )

        target_bans_out: list[dict[str, Any]] = []
        for cname, b_cnt in bans_against_team.most_common(8):
            played_when_open = len(team_champ_games.get(cname, []))
            wins_when_open = sum(1 for g in team_champ_games.get(cname, []) if g.teams[tid].won)
            target_bans_out.append(
                {
                    "champion": cname,
                    "bans": b_cnt,
                    "rate": _safe_rate(b_cnt, len(tgames)),
                    "games_played_when_open": played_when_open,
                    "wins_when_open": wins_when_open,
                }
            )

        own_bans_out = [
            {"champion": cname, "bans": b_cnt, "rate": _safe_rate(b_cnt, len(tgames))}
            for cname, b_cnt in bans_by_team.most_common(8)
        ]

        how_to_win = _build_how_to_win(
            team_name=tname,
            all_metrics=all_m,
            blue_metrics=blue_m,
            red_metrics=red_m,
            draft_to_macro=draft_to_macro,
            target_bans=target_bans_out,
            fearless_by_game=fearless_by_game,
            team_games=tgames,
            team_id=tid,
        )

        # Recent 15 matches provenance ledger
        recent_matches: list[dict[str, Any]] = []
        for g in reversed(tgames[-15:]):
            tr = g.teams[tid]
            opp = next(t for otid, t in g.teams.items() if otid != tid)
            recent_matches.append(
                {
                    "series_id": g.series_id,
                    "game_number": g.game_number,
                    "date": g.started_at[:10],
                    "event": g.event,
                    "stage": g.stage,
                    "patch": g.patch,
                    "side": tr.side,
                    "opponent_id": opp.team_id,
                    "opponent_name": canonical_team_names.get(opp.team_id, opp.team_name),
                    "won": tr.won,
                    "duration_sec": g.duration_sec,
                    "kills": tr.kills,
                    "deaths": tr.deaths,
                    "gd14": _gd14_for_team(g, tid),
                    "voidgrubs": tr.voidgrubs,
                    "dragons": tr.dragons,
                    "picks": [p.champion for p in sorted(tr.players, key=lambda p: role_order.get(p.role, 9))],
                    "bans": [a.champion for a in g.draft_actions if a.action_type == "ban" and a.team_id == tid],
                }
            )

        scouting_teams[tid] = {
            "team_id": tid,
            "name": tname,
            "region": region,
            "is_cloud9": tid == CLOUD9_TEAM_ID,
            "series_count": len(team_series_map[tid]),
            "events": sorted(team_events_map[tid]),
            "patches": list(by_patch.keys()),
            "summary": {
                "all": all_m,
                "blue": blue_m,
                "red": red_m,
            },
            "by_patch": by_patch,
            "fearless_by_game": fearless_by_game,
            "players": players_out,
            "target_bans_against": target_bans_out,
            "own_top_bans": own_bans_out,
            "draft_to_macro": draft_to_macro,
            "how_to_win": how_to_win,
            "recent_matches": recent_matches,
        }

        draft_teams[tid] = {
            "team_id": tid,
            "name": tname,
            "games": len(tgames),
            "wins": all_m["wins"],
            "winrate": all_m["winrate"],
            "champion_pool_map": champ_pool_map,
            "top_signature_champions": [
                cname for cname, _ in sorted(team_champ_games.items(), key=lambda kv: len(kv[1]), reverse=True)[:12]
            ],
            "most_banned_against": [b["champion"] for b in target_bans_out[:6]],
        }

        teams_index.append(
            {
                "team_id": tid,
                "name": tname,
                "region": region,
                "is_cloud9": tid == CLOUD9_TEAM_ID,
                "games": len(tgames),
                "wins": all_m["wins"],
                "winrate": all_m["winrate"],
                "series_count": len(team_series_map[tid]),
                "patches": list(by_patch.keys())[:6],
            }
        )

    # Real Bo5 series presets for interactive Fearless Draft playback (Cloud9 Kia prioritized)
    bo5_candidates: list[tuple[int, int, str, list[ParsedGame]]] = []
    for sid, sgames in series_games_map.items():
        if len(sgames) >= 4:
            has_c9 = any(CLOUD9_TEAM_ID in g.teams for g in sgames)
            has_full_drafts = all(len(g.draft_actions) >= 18 for g in sgames)
            if has_full_drafts:
                bo5_candidates.append((1 if has_c9 else 0, len(sgames), sgames[-1].started_at, sgames))

    bo5_candidates.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
    bo5_presets: list[dict[str, Any]] = []
    for _, _, _, sgames in bo5_candidates[:8]:
        sgames_sorted = sorted(sgames, key=lambda gm: gm.game_number)
        g0 = sgames_sorted[0]
        tids = list(g0.teams.keys())
        t1_name = canonical_team_names.get(tids[0], g0.teams[tids[0]].team_name)
        t2_name = canonical_team_names.get(tids[1], g0.teams[tids[1]].team_name)
        preset_games = []
        for g in sgames_sorted:
            blue_t = next(t for t in g.teams.values() if t.side == "blue")
            red_t = next(t for t in g.teams.values() if t.side == "red")
            preset_games.append(
                {
                    "game_number": g.game_number,
                    "patch": g.patch,
                    "blue_team_id": blue_t.team_id,
                    "blue_team_name": canonical_team_names.get(blue_t.team_id, blue_t.team_name),
                    "red_team_id": red_t.team_id,
                    "red_team_name": canonical_team_names.get(red_t.team_id, red_t.team_name),
                    "winner_side": "blue" if blue_t.won else "red",
                    "duration_sec": g.duration_sec,
                    "blue_bans": [a.champion for a in g.draft_actions if a.action_type == "ban" and a.side == "blue"][:5],
                    "red_bans": [a.champion for a in g.draft_actions if a.action_type == "ban" and a.side == "red"][:5],
                    "blue_picks": [a.champion for a in g.draft_actions if a.action_type == "pick" and a.side == "blue"][:5],
                    "red_picks": [a.champion for a in g.draft_actions if a.action_type == "pick" and a.side == "red"][:5],
                }
            )
        bo5_presets.append(
            {
                "series_id": g0.series_id,
                "label": f"{t1_name} vs {t2_name} ({g0.event})",
                "event": g0.event,
                "stage": g0.stage,
                "date": g0.started_at[:10],
                "patch": g0.patch,
                "team_ids": tids,
                "has_cloud9": CLOUD9_TEAM_ID in tids,
                "games_count": len(preset_games),
                "games": preset_games,
            }
        )

    fearless_global = []
    for gnum in range(1, 6):
        n = fg_games[gnum]
        if n == 0:
            continue
        fearless_global.append(
            {
                "game_number": gnum,
                "games": n,
                "blue_winrate": _safe_rate(fg_blue_wins[gnum], n),
                "unique_champions": len(fg_champs[gnum]),
                "avg_duration_sec": round(sum(fg_durations[gnum]) / n, 1),
                "top_picks": [
                    {"champion": c, "picks": cnt}
                    for c, cnt in fg_champs[gnum].most_common(5)
                ],
            }
        )

    overview = {
        "dataset_meta": {
            "source": "GRID Official Esports Data (Sky's The Limit 2026 Hackathon)",
            "total_series_files": hygiene_stats["total_series_files"],
            "valid_series_with_games": len(series_games_map),
            "valid_games": total_games,
            "teams_count": len(teams_index),
            "champions_count": len(champions_out),
            "tournaments_count": len(events_counter),
            "blue_wins": blue_wins,
            "blue_side_winrate": blue_side_winrate,
            "date_min": min(dates) if dates else "",
            "date_max": max(dates) if dates else "",
            "patches": [
                {"patch": p, "games": c}
                for p, c in sorted(
                    patches_counter.items(),
                    key=lambda kv: tuple(int(x) if x.isdigit() else 0 for x in kv[0].split(".")),
                    reverse=True,
                )
            ],
            "events": [
                {"event": e, "games": c}
                for e, c in events_counter.most_common()
            ],
            "hygiene": hygiene_stats,
        },
        "fearless_global": fearless_global,
        "teams_index": teams_index,
        "bo5_presets": bo5_presets,
    }

    draft_model = {
        "blue_side_winrate": blue_side_winrate,
        "total_games": total_games,
        "champions": champions_out,
        "synergies": synergies_out,
        "counters": counters_out,
        "teams": draft_teams,
    }

    return overview, draft_model, scouting_teams


def build_all_datasets(
    data_dir: Path,
    output_dir: Path,
    max_series: int | None = None,
    workers: int | None = None,
) -> dict[str, Any]:
    """Stream-parse official GRID LoL feeds and write static aggregate JSON bundles."""
    series_csv = data_dir / "lol" / "series.csv"
    teams_csv = data_dir / "meta" / "teams.csv"

    canonical_team_names: dict[str, str] = {}
    if teams_csv.is_file():
        with open(teams_csv, encoding="utf-8", newline="") as f:
            for row in csv.DictReader(f):
                if row.get("title") == "lol":
                    canonical_team_names[row["team_id"]] = row["name"]

    tasks: list[tuple[str, str, dict[str, str]]] = []
    with open(series_csv, encoding="utf-8", newline="") as f:
        for row in csv.DictReader(f):
            rel = row.get("file", "")
            zst_path = data_dir / rel
            if zst_path.is_file():
                tasks.append((str(zst_path), str(row["series_id"]), dict(row)))

    if max_series is not None:
        tasks = tasks[:max_series]

    max_workers = workers or min(max(os.cpu_count() or 4, 2), 12)
    results: list[SeriesParseResult] = []
    if max_workers <= 1 or len(tasks) <= 4:
        results = [_parse_worker(t) for t in tasks]
    else:
        with concurrent.futures.ProcessPoolExecutor(max_workers=max_workers) as pool:
            results = list(pool.map(_parse_worker, tasks, chunksize=8))

    all_games: list[ParsedGame] = []
    hygiene = {
        "total_series_files": len(tasks),
        "sessions_seen": 0,
        "valid_sessions": 0,
        "invalid_sessions_skipped": 0,
        "dual_session_series_handled": 0,
        "rolled_back_games": 0,
        "unfinished_games_skipped": 0,
    }
    for res in results:
        all_games.extend(res.games)
        hygiene["sessions_seen"] += res.sessions_seen
        hygiene["valid_sessions"] += res.valid_sessions
        hygiene["invalid_sessions_skipped"] += res.invalid_sessions_skipped
        if res.sessions_seen > 1:
            hygiene["dual_session_series_handled"] += 1
        hygiene["rolled_back_games"] += res.rolled_back_games
        hygiene["unfinished_games_skipped"] += res.unfinished_games_skipped

    overview, draft_model, scouting_teams = aggregate_games(
        parsed_games=all_games,
        hygiene_stats=hygiene,
        canonical_team_names=canonical_team_names,
    )

    output_dir.mkdir(parents=True, exist_ok=True)
    teams_dir = output_dir / "teams"
    teams_dir.mkdir(parents=True, exist_ok=True)

    for filename, payload in (
        ("overview.json", overview),
        ("draft_model.json", draft_model),
    ):
        target = output_dir / filename
        with open(target, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))

    for tid, profile in scouting_teams.items():
        with open(teams_dir / f"{tid}.json", "w", encoding="utf-8") as handle:
            json.dump(profile, handle, ensure_ascii=False, separators=(",", ":"))

    # Remove monolithic file if present from an earlier run
    legacy_mono = output_dir / "scouting_teams.json"
    if legacy_mono.is_file():
        legacy_mono.unlink()

    return {
        "output_dir": str(output_dir),
        "valid_games": overview["dataset_meta"]["valid_games"],
        "teams_count": overview["dataset_meta"]["teams_count"],
        "champions_count": overview["dataset_meta"]["champions_count"],
        "bo5_presets": len(overview["bo5_presets"]),
        "hygiene": hygiene,
    }
