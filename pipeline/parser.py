"""Streaming parser for official GRID League of Legends .jsonl.zst event feeds."""

from __future__ import annotations

import itertools
import json
import math
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Iterable

import zstandard as zstd

from pipeline.config import (
    EARLY_JUNGLE_END_SEC,
    EARLY_KILL_CUTOFF_SEC,
    EARLY_ROLE_END_SEC,
    EARLY_ROLE_START_SEC,
    GOLD_SNAPSHOT_MINUTES,
    LANE_ANCHORS,
)


@dataclass(slots=True)
class PlayerGameRecord:
    """Per-player final box score and inferred role for a single completed LoL game."""

    player_id: str
    player_name: str
    team_id: str
    side: str
    role: str
    champion: str
    kills: int
    deaths: int
    assists: int
    minion_kills: int
    neutral_kills: int
    ward_kills: int
    total_gold: int
    damage_dealt: int
    damage_per_minute: float
    vision_score: float
    kill_participation: float
    early_avg_pos: tuple[float, float] | None = None


@dataclass(slots=True)
class TeamGameRecord:
    """Per-team macro, objective, and gold-timeline summary for a single LoL game."""

    team_id: str
    team_name: str
    side: str
    won: bool
    kills: int
    deaths: int
    total_gold: int
    vision_score: float
    first_blood: bool
    first_tower: bool
    first_tower_sec: int | None
    first_dragon: bool
    first_dragon_sec: int | None
    first_voidgrub: bool
    first_voidgrub_sec: int | None
    first_herald: bool
    first_herald_sec: int | None
    first_baron: bool
    first_baron_sec: int | None
    first_atakhan: bool
    first_atakhan_sec: int | None
    voidgrubs: int
    dragons: int
    heralds: int
    barons: int
    atakhans: int
    plates_top: int
    plates_mid: int
    plates_bot: int
    towers_destroyed: int
    baron_power_play_avg: float | None
    first_scuttle_side: str | None  # "top" | "bot" | None
    first_scuttle_sec: int | None
    jungle_start_side: str | None  # "top" | "bot" | None
    gold_at: dict[int, int] = field(default_factory=dict)
    jungle_path: list[tuple[int, float, float]] = field(default_factory=list)
    early_kills: list[dict[str, Any]] = field(default_factory=list)
    players: list[PlayerGameRecord] = field(default_factory=list)


@dataclass(slots=True)
class DraftActionRecord:
    """One ban or pick step from a game's draftActions sequence."""

    sequence: int
    action_type: str  # "ban" | "pick"
    team_id: str
    side: str
    champion: str


@dataclass(slots=True)
class ParsedGame:
    """Complete verified LoL game extracted from a valid GRID feed session."""

    series_id: str
    game_id: str
    game_number: int
    event: str
    stage: str
    scheduled_start: str
    started_at: str
    patch: str
    duration_sec: int
    winner_team_id: str
    teams: dict[str, TeamGameRecord]
    draft_actions: list[DraftActionRecord]


@dataclass(slots=True)
class SeriesParseResult:
    """Result of streaming one GRID LoL series file, including data-hygiene counters."""

    series_id: str
    games: list[ParsedGame]
    sessions_seen: int
    valid_sessions: int
    invalid_sessions_skipped: int
    rolled_back_games: int
    unfinished_games_skipped: int


@dataclass
class _GameEventTracker:
    """Mutable per-game accumulator updated while streaming envelopes."""

    last_sec: int = 0
    player_gold: dict[str, int] = field(default_factory=dict)
    player_team: dict[str, str] = field(default_factory=dict)
    gold_snapshots: dict[int, dict[str, int]] = field(default_factory=dict)
    early_pos_sum: dict[str, list[float]] = field(default_factory=dict)
    # player_id -> bucket_idx (0..11 for 90..270s every 15s) -> [sum_x, sum_y, cnt]
    early_path_buckets: dict[str, dict[int, list[float]]] = field(default_factory=dict)
    early_kills: list[dict[str, Any]] = field(default_factory=list)
    first_scuttle_team: str | None = None
    first_scuttle_side: str | None = None
    first_scuttle_sec: int | None = None
    first_voidgrub_team: str | None = None
    first_voidgrub_sec: int | None = None
    first_dragon_team: str | None = None
    first_dragon_sec: int | None = None
    first_herald_team: str | None = None
    first_herald_sec: int | None = None
    first_baron_team: str | None = None
    first_baron_sec: int | None = None
    first_atakhan_team: str | None = None
    first_atakhan_sec: int | None = None
    first_tower_team: str | None = None
    first_tower_sec: int | None = None


@dataclass
class _SessionAccumulator:
    """Mutable state for a single GRID feed session (grid-started-feed..ended)."""

    final_full_state: dict[str, Any] | None = None
    active_game_id: str | None = None
    rolled_back_game_ids: set[str] = field(default_factory=set)
    trackers: dict[str, _GameEventTracker] = field(default_factory=dict)

    def tracker_for(self, game_id: str) -> _GameEventTracker:
        tracker = self.trackers.get(game_id)
        if tracker is None:
            tracker = _GameEventTracker()
            self.trackers[game_id] = tracker
        return tracker


def _unit_kill_count(player_state: dict[str, Any], unit_name: str) -> int:
    for item in player_state.get("unitKills") or ():
        if item.get("unitName") == unit_name:
            return int(item.get("count") or 0)
    return 0


def _objective_entry(team_state: dict[str, Any], obj_type: str) -> tuple[int, bool]:
    for item in team_state.get("objectives") or ():
        if item.get("type") == obj_type:
            return int(item.get("completionCount") or 0), bool(item.get("completedFirst"))
    return 0, False


def _sum_objectives_matching(team_state: dict[str, Any], substring: str) -> tuple[int, bool]:
    total = 0
    first = False
    for item in team_state.get("objectives") or ():
        if substring in str(item.get("type") or ""):
            total += int(item.get("completionCount") or 0)
            if item.get("completedFirst"):
                first = True
    return total, first


def infer_team_roles(
    raw_players: list[dict[str, Any]],
    early_pos_avg: dict[str, tuple[float, float]],
) -> dict[str, str]:
    """Infer TOP/JGL/MID/BOT/SUP roles using neutral CS, vision/minion CS, and 90-480s positions."""
    if not raw_players:
        return {}

    remaining = list(raw_players)
    assigned: dict[str, str] = {}

    # 1. Jungler: highest neutralMinion kills (tie-break by vision then id)
    jgl_player = max(
        remaining,
        key=lambda p: (
            _unit_kill_count(p, "neutralMinion"),
            -float(_unit_kill_count(p, "minion")),
            str(p.get("id", "")),
        ),
    )
    assigned[str(jgl_player["id"])] = "JGL"
    remaining.remove(jgl_player)

    if not remaining:
        return assigned

    # 2. Support: fewest lane minion kills, tie-broken by highest visionScore
    sup_player = min(
        remaining,
        key=lambda p: (
            _unit_kill_count(p, "minion"),
            -float(p.get("visionScore") or 0.0),
            float(p.get("totalMoneyEarned") or p.get("netWorth") or 0.0),
        ),
    )
    assigned[str(sup_player["id"])] = "SUP"
    remaining.remove(sup_player)

    lane_roles = ("TOP", "MID", "BOT")
    if len(remaining) != 3:
        for idx, pl in enumerate(remaining):
            assigned[str(pl["id"])] = lane_roles[idx % 3]
        return assigned

    # 3. Remaining 3 laners: globally optimal 1-to-1 permutation to TOP/MID/BOT anchors
    if all(str(p["id"]) in early_pos_avg for p in remaining):
        best_perm: tuple[str, ...] | None = None
        best_cost = math.inf
        for perm in itertools.permutations(lane_roles):
            cost = 0.0
            for pl, role in zip(remaining, perm):
                px, py = early_pos_avg[str(pl["id"])]
                ax, ay = LANE_ANCHORS[role]
                cost += math.hypot(px - ax, py - ay)
            if cost < best_cost:
                best_cost = cost
                best_perm = perm
        if best_perm is not None:
            for pl, role in zip(remaining, best_perm):
                assigned[str(pl["id"])] = role
            return assigned

    # Fallback when position telemetry is absent for a player
    ordered = sorted(
        remaining,
        key=lambda p: (
            float(p.get("experiencePoints") or 0.0),
            float(p.get("totalMoneyEarned") or 0.0),
        ),
        reverse=True,
    )
    for pl, role in zip(ordered, ("MID", "TOP", "BOT")):
        assigned[str(pl["id"])] = role
    return assigned


def _record_player_telemetry(
    tracker: _GameEventTracker,
    player_id: str,
    team_id: str | None,
    gold_val: int | None,
    position: dict[str, Any] | None,
) -> None:
    if team_id:
        tracker.player_team[player_id] = team_id
    if gold_val is not None:
        tracker.player_gold[player_id] = gold_val
    if position and EARLY_ROLE_START_SEC <= tracker.last_sec <= EARLY_ROLE_END_SEC:
        px = float(position.get("x") or 0.0)
        py = float(position.get("y") or 0.0)
        acc = tracker.early_pos_sum.get(player_id)
        if acc is None:
            tracker.early_pos_sum[player_id] = [px, py, 1.0]
        else:
            acc[0] += px
            acc[1] += py
            acc[2] += 1.0
        if tracker.last_sec <= EARLY_JUNGLE_END_SEC:
            bucket = (tracker.last_sec - EARLY_ROLE_START_SEC) // 15
            p_buckets = tracker.early_path_buckets.setdefault(player_id, {})
            b_acc = p_buckets.get(bucket)
            if b_acc is None:
                p_buckets[bucket] = [px, py, 1.0]
            else:
                b_acc[0] += px
                b_acc[1] += py
                b_acc[2] += 1.0


def _maybe_snapshot_gold(tracker: _GameEventTracker) -> None:
    if len(tracker.player_gold) < 10:
        return
    for minute in GOLD_SNAPSHOT_MINUTES:
        if minute not in tracker.gold_snapshots and tracker.last_sec >= minute * 60:
            totals: dict[str, int] = {}
            for pid, gval in tracker.player_gold.items():
                tid = tracker.player_team.get(pid)
                if tid:
                    totals[tid] = totals.get(tid, 0) + gval
            if len(totals) == 2:
                tracker.gold_snapshots[minute] = totals


def _select_active_game(
    games_list: list[dict[str, Any]],
    active_game_id: str | None,
) -> dict[str, Any] | None:
    if not games_list:
        return None
    if len(games_list) == 1:
        return games_list[0]
    if active_game_id:
        for game in games_list:
            if game.get("id") == active_game_id:
                return game
    for game in reversed(games_list):
        if game.get("started") and not game.get("finished"):
            return game
    return games_list[-1]


def _extract_event_team_id(event: dict[str, Any]) -> str | None:
    actor = event.get("actor") or {}
    actor_state = actor.get("state") or {}
    if actor.get("type") == "team":
        return str(actor.get("id") or actor_state.get("id") or "") or None
    tid = actor_state.get("teamId")
    return str(tid) if tid else None


def _finalize_session_games(
    session: _SessionAccumulator,
    series_id: str,
    meta_series: dict[str, str],
) -> tuple[list[ParsedGame], int]:
    """Build ParsedGame instances from a validated session's final full state."""
    full_state = session.final_full_state
    if not full_state:
        return [], 0

    parsed_games: list[ParsedGame] = []
    unfinished_skipped = 0

    for idx, game in enumerate(full_state.get("games") or (), start=1):
        gid = str(game.get("id") or "")
        if not gid or gid in session.rolled_back_game_ids:
            continue
        if not game.get("finished"):
            unfinished_skipped += 1
            continue

        raw_teams = game.get("teams") or []
        if len(raw_teams) != 2:
            unfinished_skipped += 1
            continue

        winner_team_id = ""
        for rt in raw_teams:
            if rt.get("won"):
                winner_team_id = str(rt.get("id") or "")
                break
        if not winner_team_id:
            unfinished_skipped += 1
            continue

        tracker = session.trackers.get(gid, _GameEventTracker())
        early_pos_avg: dict[str, tuple[float, float]] = {
            pid: (acc[0] / acc[2], acc[1] / acc[2])
            for pid, acc in tracker.early_pos_sum.items()
            if acc[2] > 0
        }

        team_side_by_id: dict[str, str] = {}
        team_records: dict[str, TeamGameRecord] = {}

        for rt in raw_teams:
            tid = str(rt.get("id") or "").strip()
            tname = str(rt.get("name") or "").strip()
            side = str(rt.get("side") or "").strip().lower()
            team_side_by_id[tid] = side

            raw_players = [
                p
                for p in (rt.get("players") or ())
                if str(p.get("participationStatus") or "active").lower() == "active"
            ]
            if len(raw_players) < 5:
                raw_players = list(rt.get("players") or ())[:5]

            role_map = infer_team_roles(raw_players, early_pos_avg)
            player_records: list[PlayerGameRecord] = []
            jgl_pid: str | None = None

            for pl in raw_players:
                pid = str(pl.get("id") or "")
                role = role_map.get(pid, "MID")
                if role == "JGL":
                    jgl_pid = pid
                champ_obj = pl.get("character") or {}
                player_records.append(
                    PlayerGameRecord(
                        player_id=pid,
                        player_name=str(pl.get("name") or "").strip(),
                        team_id=tid,
                        side=side,
                        role=role,
                        champion=str(champ_obj.get("name") or "Unknown").strip(),
                        kills=int(pl.get("kills") or 0),
                        deaths=int(pl.get("deaths") or 0),
                        assists=int(pl.get("killAssistsGiven") or 0),
                        minion_kills=_unit_kill_count(pl, "minion"),
                        neutral_kills=_unit_kill_count(pl, "neutralMinion"),
                        ward_kills=_unit_kill_count(pl, "ward"),
                        total_gold=int(pl.get("totalMoneyEarned") or pl.get("netWorth") or 0),
                        damage_dealt=int(pl.get("damageDealt") or 0),
                        damage_per_minute=round(float(pl.get("damagePerMinute") or 0.0), 1),
                        vision_score=round(float(pl.get("visionScore") or 0.0), 1),
                        kill_participation=round(float(pl.get("killParticipation") or 0.0), 1),
                        early_avg_pos=early_pos_avg.get(pid),
                    )
                )

            voidgrubs, first_vg_obj = _objective_entry(rt, "slayVoidGrub")
            dragons, first_dr_obj = _objective_entry(rt, "slayDragon")
            heralds, first_hr_obj = _objective_entry(rt, "slayRiftHerald")
            barons, first_br_obj = _objective_entry(rt, "slayBaron")
            atakhans, first_at_obj = _sum_objectives_matching(rt, "Atakhan")
            plates_top, _ = _objective_entry(rt, "destroyTurretPlateTop")
            plates_mid, _ = _objective_entry(rt, "destroyTurretPlateMid")
            plates_bot, _ = _objective_entry(rt, "destroyTurretPlateBot")
            towers_destroyed, first_tw_obj = _objective_entry(rt, "destroyTower")

            bpp_vals = [
                float(item.get("value") or 0.0)
                for item in (rt.get("baronPowerPlays") or ())
                if item.get("value") is not None
            ]
            bpp_avg = round(sum(bpp_vals) / len(bpp_vals), 1) if bpp_vals else None

            # Extract jungler 90-270s path and start quadrant (top half y > x vs bot half y <= x)
            jungle_path: list[tuple[int, float, float]] = []
            jungle_start_side: str | None = None
            if jgl_pid and jgl_pid in tracker.early_path_buckets:
                for b_idx in sorted(tracker.early_path_buckets[jgl_pid].keys()):
                    sx, sy, cnt = tracker.early_path_buckets[jgl_pid][b_idx]
                    sec_mid = EARLY_ROLE_START_SEC + b_idx * 15 + 7
                    jungle_path.append((sec_mid, round(sx / cnt, 1), round(sy / cnt, 1)))
                if jungle_path:
                    _, x0, y0 = jungle_path[0]
                    # Above main diagonal (y > x) = top half of Summoner's Rift
                    jungle_start_side = "top" if y0 > x0 else "bot"

            gold_at: dict[int, int] = {}
            for minute, snap in tracker.gold_snapshots.items():
                if tid in snap:
                    gold_at[minute] = snap[tid]

            team_early_kills = [k for k in tracker.early_kills if k["team_id"] == tid]

            team_records[tid] = TeamGameRecord(
                team_id=tid,
                team_name=tname,
                side=side,
                won=bool(rt.get("won")),
                kills=int(rt.get("kills") or rt.get("score") or 0),
                deaths=int(rt.get("deaths") or 0),
                total_gold=int(rt.get("totalMoneyEarned") or rt.get("netWorth") or 0),
                vision_score=round(float(rt.get("visionScore") or 0.0), 1),
                first_blood=bool(rt.get("firstKill")),
                first_tower=(tracker.first_tower_team == tid) if tracker.first_tower_team else first_tw_obj,
                first_tower_sec=tracker.first_tower_sec if tracker.first_tower_team == tid else None,
                first_dragon=(tracker.first_dragon_team == tid) if tracker.first_dragon_team else first_dr_obj,
                first_dragon_sec=tracker.first_dragon_sec if tracker.first_dragon_team == tid else None,
                first_voidgrub=(tracker.first_voidgrub_team == tid) if tracker.first_voidgrub_team else first_vg_obj,
                first_voidgrub_sec=tracker.first_voidgrub_sec if tracker.first_voidgrub_team == tid else None,
                first_herald=(tracker.first_herald_team == tid) if tracker.first_herald_team else first_hr_obj,
                first_herald_sec=tracker.first_herald_sec if tracker.first_herald_team == tid else None,
                first_baron=(tracker.first_baron_team == tid) if tracker.first_baron_team else first_br_obj,
                first_baron_sec=tracker.first_baron_sec if tracker.first_baron_team == tid else None,
                first_atakhan=(tracker.first_atakhan_team == tid) if tracker.first_atakhan_team else first_at_obj,
                first_atakhan_sec=tracker.first_atakhan_sec if tracker.first_atakhan_team == tid else None,
                voidgrubs=voidgrubs,
                dragons=dragons,
                heralds=heralds,
                barons=barons,
                atakhans=atakhans,
                plates_top=plates_top,
                plates_mid=plates_mid,
                plates_bot=plates_bot,
                towers_destroyed=towers_destroyed,
                baron_power_play_avg=bpp_avg,
                first_scuttle_side=(
                    tracker.first_scuttle_side if tracker.first_scuttle_team == tid else None
                ),
                first_scuttle_sec=(
                    tracker.first_scuttle_sec if tracker.first_scuttle_team == tid else None
                ),
                jungle_start_side=jungle_start_side,
                gold_at=gold_at,
                jungle_path=jungle_path,
                early_kills=team_early_kills,
                players=player_records,
            )

        draft_actions: list[DraftActionRecord] = []
        raw_draft = sorted(
            game.get("draftActions") or (),
            key=lambda d: int(d.get("sequenceNumber") or 0),
        )
        for act in raw_draft:
            drafter_id = str((act.get("drafter") or {}).get("id") or "")
            draftable = act.get("draftable") or {}
            champ_name = str(draftable.get("name") or "").strip()
            if not champ_name:
                continue
            draft_actions.append(
                DraftActionRecord(
                    sequence=int(act.get("sequenceNumber") or 0),
                    action_type=str(act.get("type") or "").lower(),
                    team_id=drafter_id,
                    side=team_side_by_id.get(drafter_id, ""),
                    champion=champ_name,
                )
            )

        clock = game.get("clock") or {}
        duration_sec = int(clock.get("currentSeconds") or tracker.last_sec or 0)
        title_ver = game.get("titleVersion") or {}
        patch = str(title_ver.get("name") or "")
        # Normalize patch like "15.8.1" -> "15.8"
        patch_parts = patch.split(".")
        if len(patch_parts) >= 2:
            patch = f"{patch_parts[0]}.{patch_parts[1]}"

        game_number = int(game.get("sequenceNumber") or idx)
        parsed_games.append(
            ParsedGame(
                series_id=series_id,
                game_id=gid,
                game_number=game_number,
                event=meta_series.get("event", ""),
                stage=meta_series.get("stage", ""),
                scheduled_start=meta_series.get("scheduled_start", ""),
                started_at=str(game.get("startedAt") or meta_series.get("scheduled_start", "")),
                patch=patch,
                duration_sec=duration_sec,
                winner_team_id=winner_team_id,
                teams=team_records,
                draft_actions=draft_actions,
            )
        )

    return parsed_games, unfinished_skipped


def parse_series_stream(
    lines: Iterable[str],
    series_id: str,
    meta_series: dict[str, str] | None = None,
) -> SeriesParseResult:
    """Stream-parse JSONL lines for a single GRID series, separating multiple feed sessions."""
    meta = meta_series or {}
    sessions: list[_SessionAccumulator] = []
    current: _SessionAccumulator | None = None

    for raw_line in lines:
        raw_line = raw_line.strip()
        if not raw_line:
            continue
        envelope = json.loads(raw_line)
        for ev in envelope.get("events") or ():
            ev_type = str(ev.get("type") or "")
            if ev_type == "grid-started-feed" or current is None:
                current = _SessionAccumulator()
                sessions.append(current)

            if ev_type == "series-started-game":
                gid = str((ev.get("target") or {}).get("id") or "")
                if gid:
                    current.active_game_id = gid
            elif ev_type == "series-!started-game":
                gid = str((ev.get("target") or {}).get("id") or "")
                if gid:
                    current.rolled_back_game_ids.add(gid)

            series_state = ev.get("seriesState") or {}
            if ev.get("includesFullState") and series_state:
                current.final_full_state = series_state

            games_list = series_state.get("games") or []
            active_game = _select_active_game(games_list, current.active_game_id)
            if active_game is None:
                continue
            gid = str(active_game.get("id") or current.active_game_id or "")
            if not gid or gid in current.rolled_back_game_ids:
                continue

            tracker = current.tracker_for(gid)
            clock = active_game.get("clock") or {}
            sec = clock.get("currentSeconds")
            if sec is not None:
                tracker.last_sec = int(sec)

            # Update player telemetry from partial/full game teams
            for team in active_game.get("teams") or ():
                tid = str(team.get("id") or "") or None
                for pl in team.get("players") or ():
                    pid = str(pl.get("id") or "")
                    if not pid:
                        continue
                    gval = pl.get("totalMoneyEarned")
                    if gval is None:
                        gval = pl.get("netWorth")
                    _record_player_telemetry(
                        tracker,
                        pid,
                        tid,
                        int(gval) if gval is not None else None,
                        pl.get("position"),
                    )

            # Update telemetry from actor/target game state (covers high-frequency updates)
            for key in ("actor", "target"):
                obj = ev.get(key) or {}
                if obj.get("type") == "player":
                    st = obj.get("state") or {}
                    pid = str(st.get("id") or "")
                    tid = str(st.get("teamId") or "") or None
                    gst = st.get("game") or {}
                    if pid:
                        gval = gst.get("totalMoneyEarned")
                        if gval is None:
                            gval = gst.get("netWorth")
                        _record_player_telemetry(
                            tracker,
                            pid,
                            tid,
                            int(gval) if gval is not None else None,
                            gst.get("position"),
                        )

            _maybe_snapshot_gold(tracker)

            # Track objective first timings and early kills
            actor_tid = _extract_event_team_id(ev)
            if ev_type == "player-killed-player" and tracker.last_sec <= EARLY_KILL_CUTOFF_SEC:
                target_st = (ev.get("target") or {}).get("state") or {}
                victim_pos = (target_st.get("game") or {}).get("position")
                actor_st = (ev.get("actor") or {}).get("state") or {}
                killer_pos = (actor_st.get("game") or {}).get("position")
                pos = victim_pos or killer_pos
                if pos and actor_tid:
                    tracker.early_kills.append(
                        {
                            "team_id": actor_tid,
                            "sec": tracker.last_sec,
                            "x": round(float(pos.get("x") or 0.0), 1),
                            "y": round(float(pos.get("y") or 0.0), 1),
                            "first_blood": bool((actor_st.get("game") or {}).get("firstKill")),
                        }
                    )
            elif ev_type == "player-completed-slayRiftScuttlerTop":
                if tracker.first_scuttle_team is None and actor_tid:
                    tracker.first_scuttle_team = actor_tid
                    tracker.first_scuttle_side = "top"
                    tracker.first_scuttle_sec = tracker.last_sec
            elif ev_type == "player-completed-slayRiftScuttlerBot":
                if tracker.first_scuttle_team is None and actor_tid:
                    tracker.first_scuttle_team = actor_tid
                    tracker.first_scuttle_side = "bot"
                    tracker.first_scuttle_sec = tracker.last_sec
            elif ev_type == "player-completed-slayVoidGrub":
                if tracker.first_voidgrub_team is None and actor_tid:
                    tracker.first_voidgrub_team = actor_tid
                    tracker.first_voidgrub_sec = tracker.last_sec
            elif ev_type == "player-completed-slayDragon":
                if tracker.first_dragon_team is None and actor_tid:
                    tracker.first_dragon_team = actor_tid
                    tracker.first_dragon_sec = tracker.last_sec
            elif ev_type == "player-completed-slayRiftHerald":
                if tracker.first_herald_team is None and actor_tid:
                    tracker.first_herald_team = actor_tid
                    tracker.first_herald_sec = tracker.last_sec
            elif ev_type == "player-completed-slayBaron":
                if tracker.first_baron_team is None and actor_tid:
                    tracker.first_baron_team = actor_tid
                    tracker.first_baron_sec = tracker.last_sec
            elif "slay" in ev_type and "Atakhan" in ev_type:
                if tracker.first_atakhan_team is None and actor_tid:
                    tracker.first_atakhan_team = actor_tid
                    tracker.first_atakhan_sec = tracker.last_sec
            elif ev_type in ("player-destroyed-tower", "team-destroyed-tower"):
                if tracker.first_tower_team is None and actor_tid:
                    tracker.first_tower_team = actor_tid
                    tracker.first_tower_sec = tracker.last_sec

    valid_games: list[ParsedGame] = []
    valid_sessions = 0
    invalid_sessions = 0
    rolled_back = 0
    unfinished = 0

    for sess in sessions:
        rolled_back += len(sess.rolled_back_game_ids)
        if sess.final_full_state and sess.final_full_state.get("valid") is True:
            valid_sessions += 1
            games, unfin = _finalize_session_games(sess, series_id, meta)
            valid_games.extend(games)
            unfinished += unfin
        else:
            invalid_sessions += 1

    return SeriesParseResult(
        series_id=series_id,
        games=valid_games,
        sessions_seen=len(sessions),
        valid_sessions=valid_sessions,
        invalid_sessions_skipped=invalid_sessions,
        rolled_back_games=rolled_back,
        unfinished_games_skipped=unfinished,
    )


def parse_series_file(
    zst_path: Path,
    series_id: str,
    meta_series: dict[str, str] | None = None,
) -> SeriesParseResult:
    """Open a .jsonl.zst GRID feed as a stream without decompressing to disk."""
    with zstd.open(zst_path, "rt", encoding="utf-8") as handle:
        return parse_series_stream(handle, series_id=series_id, meta_series=meta_series)
