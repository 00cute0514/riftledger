"""Unit and integration tests for pipeline.parser."""

from __future__ import annotations

import json
import pathlib
from typing import Any

import pytest

from pipeline.config import resolve_data_dir
from pipeline.parser import infer_team_roles, parse_series_file, parse_series_stream


def _make_player(
    pid: str,
    name: str,
    champ: str,
    minions: int,
    neutrals: int,
    vision: float,
    gold: int = 12000,
) -> dict[str, Any]:
    return {
        "id": pid,
        "name": name,
        "participationStatus": "active",
        "character": {"id": f"c-{champ}", "name": champ},
        "kills": 3,
        "deaths": 2,
        "killAssistsGiven": 5,
        "unitKills": [
            {"unitName": "minion", "count": minions},
            {"unitName": "neutralMinion", "count": neutrals},
            {"unitName": "ward", "count": 4},
        ],
        "totalMoneyEarned": gold,
        "damageDealt": 15000,
        "damagePerMinute": 550.0,
        "visionScore": vision,
        "killParticipation": 60.0,
    }


def test_infer_team_roles_uses_cs_vision_and_lane_anchors() -> None:
    players = [
        _make_player("p-sup", "Vulcan", "Nautilus", minions=28, neutrals=0, vision=95.0),
        _make_player("p-jgl", "Blaber", "Vi", minions=32, neutrals=190, vision=45.0),
        _make_player("p-top", "Thanatos", "Rumble", minions=240, neutrals=12, vision=25.0),
        _make_player("p-mid", "Loki", "Azir", minions=270, neutrals=16, vision=30.0),
        _make_player("p-bot", "Zven", "Varus", minions=285, neutrals=10, vision=22.0),
    ]
    early_pos = {
        "p-sup": (11800.0, 2400.0),
        "p-jgl": (5500.0, 6200.0),
        "p-top": (2800.0, 11900.0),
        "p-mid": (7300.0, 7500.0),
        "p-bot": (11900.0, 2500.0),
    }
    roles = infer_team_roles(players, early_pos)
    assert roles == {
        "p-jgl": "JGL",
        "p-sup": "SUP",
        "p-top": "TOP",
        "p-mid": "MID",
        "p-bot": "BOT",
    }


def _build_synthetic_full_game(game_id: str, seq: int, winner_id: str) -> dict[str, Any]:
    blue_players = [
        _make_player("b1", "BTop", "Rumble", 220, 8, 22.0),
        _make_player("b2", "BJgl", "Xin Zhao", 35, 180, 40.0),
        _make_player("b3", "BMid", "Orianna", 250, 12, 28.0),
        _make_player("b4", "BBot", "Varus", 260, 8, 20.0),
        _make_player("b5", "BSup", "Rell", 24, 0, 88.0),
    ]
    red_players = [
        _make_player("r1", "RTop", "K'Sante", 210, 4, 21.0),
        _make_player("r2", "RJgl", "Vi", 30, 175, 38.0),
        _make_player("r3", "RMid", "Azir", 240, 10, 26.0),
        _make_player("r4", "RBot", "Corki", 255, 6, 19.0),
        _make_player("r5", "RSup", "Alistar", 22, 0, 82.0),
    ]
    return {
        "id": game_id,
        "sequenceNumber": seq,
        "started": True,
        "finished": True,
        "startedAt": "2026-02-01T20:00:00Z",
        "titleVersion": {"name": "16.3.1"},
        "clock": {"currentSeconds": 1820},
        "draftActions": [
            {"sequenceNumber": 1, "type": "ban", "drafter": {"id": "47351"}, "draftable": {"name": "Gwen"}},
            {"sequenceNumber": 2, "type": "ban", "drafter": {"id": "340"}, "draftable": {"name": "Skarner"}},
            {"sequenceNumber": 7, "type": "pick", "drafter": {"id": "47351"}, "draftable": {"name": "Rumble"}},
            {"sequenceNumber": 8, "type": "pick", "drafter": {"id": "340"}, "draftable": {"name": "Vi"}},
        ],
        "teams": [
            {
                "id": "47351",
                "name": "Cloud9 Kia",
                "side": "blue",
                "won": winner_id == "47351",
                "kills": 16,
                "deaths": 8,
                "totalMoneyEarned": 62000,
                "visionScore": 240.0,
                "firstKill": True,
                "objectives": [
                    {"type": "slayVoidGrub", "completionCount": 4, "completedFirst": True},
                    {"type": "slayDragon", "completionCount": 3, "completedFirst": True},
                    {"type": "slayBaron", "completionCount": 1, "completedFirst": True},
                    {"type": "destroyTower", "completionCount": 9, "completedFirst": True},
                    {"type": "destroyTurretPlateTop", "completionCount": 3, "completedFirst": True},
                ],
                "baronPowerPlays": [{"value": 3400}],
                "players": blue_players,
            },
            {
                "id": "340",
                "name": "FlyQuest",
                "side": "red",
                "won": winner_id == "340",
                "kills": 8,
                "deaths": 16,
                "totalMoneyEarned": 54000,
                "visionScore": 210.0,
                "firstKill": False,
                "objectives": [
                    {"type": "slayVoidGrub", "completionCount": 2, "completedFirst": False},
                    {"type": "slayDragon", "completionCount": 1, "completedFirst": False},
                ],
                "baronPowerPlays": [],
                "players": red_players,
            },
        ],
    }


def test_parse_series_stream_handles_dual_sessions_rollback_and_telemetry() -> None:
    g_rolled = _build_synthetic_full_game("g-abandoned", 1, "47351")
    g_real = _build_synthetic_full_game("g-real-1", 1, "47351")

    envelopes = [
        # Session 1 starts
        {"events": [{"type": "grid-started-feed", "includesFullState": False, "seriesState": {}}]},
        # Abandoned game started then rolled back
        {"events": [{"type": "series-started-game", "target": {"id": "g-abandoned"}, "seriesState": {}}]},
        {"events": [{"type": "series-!started-game", "target": {"id": "g-abandoned"}, "seriesState": {}}]},
        # Real game starts
        {"events": [{"type": "series-started-game", "target": {"id": "g-real-1"}, "seriesState": {}}]},
        # Early position + scuttle at 215s
        {
            "events": [
                {
                    "type": "player-completed-slayRiftScuttlerTop",
                    "actor": {
                        "type": "player",
                        "state": {
                            "id": "b2",
                            "teamId": "47351",
                            "game": {"totalMoneyEarned": 1400, "position": {"x": 4600.0, "y": 9800.0}},
                        },
                    },
                    "seriesState": {
                        "games": [
                            {
                                "id": "g-real-1",
                                "clock": {"currentSeconds": 215},
                                "teams": [
                                    {
                                        "id": "47351",
                                        "players": [
                                            {"id": "b1", "totalMoneyEarned": 1200, "position": {"x": 2700.0, "y": 11800.0}},
                                            {"id": "b2", "totalMoneyEarned": 1400, "position": {"x": 4600.0, "y": 9800.0}},
                                            {"id": "b3", "totalMoneyEarned": 1350, "position": {"x": 7400.0, "y": 7300.0}},
                                            {"id": "b4", "totalMoneyEarned": 1300, "position": {"x": 11900.0, "y": 2400.0}},
                                            {"id": "b5", "totalMoneyEarned": 900, "position": {"x": 11600.0, "y": 2600.0}},
                                        ],
                                    },
                                    {
                                        "id": "340",
                                        "players": [
                                            {"id": "r1", "totalMoneyEarned": 1150, "position": {"x": 3100.0, "y": 12200.0}},
                                            {"id": "r2", "totalMoneyEarned": 1250, "position": {"x": 9200.0, "y": 5400.0}},
                                            {"id": "r3", "totalMoneyEarned": 1200, "position": {"x": 7600.0, "y": 7600.0}},
                                            {"id": "r4", "totalMoneyEarned": 1200, "position": {"x": 12200.0, "y": 2900.0}},
                                            {"id": "r5", "totalMoneyEarned": 850, "position": {"x": 12100.0, "y": 3100.0}},
                                        ],
                                    },
                                ],
                            }
                        ]
                    },
                }
            ]
        },
        # Early kill at 350s (within 0..14m early-kill window)
        {
            "events": [
                {
                    "type": "player-killed-player",
                    "actor": {
                        "type": "player",
                        "state": {
                            "id": "b2",
                            "teamId": "47351",
                            "game": {"totalMoneyEarned": 2500, "firstKill": True, "position": {"x": 4700.0, "y": 9900.0}},
                        },
                    },
                    "target": {
                        "type": "player",
                        "state": {
                            "id": "r2",
                            "teamId": "340",
                            "game": {"totalMoneyEarned": 2100, "position": {"x": 4800.0, "y": 10000.0}},
                        },
                    },
                    "seriesState": {
                        "games": [
                            {
                                "id": "g-real-1",
                                "clock": {"currentSeconds": 350},
                            }
                        ]
                    },
                }
            ]
        },
        # 14-minute gold update (845s)
        {
            "events": [
                {
                    "type": "player-purchased-item",
                    "actor": {
                        "type": "player",
                        "state": {
                            "id": "b2",
                            "teamId": "47351",
                            "game": {"totalMoneyEarned": 5200},
                        },
                    },
                    "seriesState": {
                        "games": [
                            {
                                "id": "g-real-1",
                                "clock": {"currentSeconds": 845},
                                "teams": [
                                    {
                                        "id": "47351",
                                        "players": [
                                            {"id": "b1", "totalMoneyEarned": 5000},
                                            {"id": "b2", "totalMoneyEarned": 5200},
                                            {"id": "b3", "totalMoneyEarned": 5100},
                                            {"id": "b4", "totalMoneyEarned": 5300},
                                            {"id": "b5", "totalMoneyEarned": 3400},
                                        ],
                                    },
                                    {
                                        "id": "340",
                                        "players": [
                                            {"id": "r1", "totalMoneyEarned": 4600},
                                            {"id": "r2", "totalMoneyEarned": 4100},
                                            {"id": "r3", "totalMoneyEarned": 4700},
                                            {"id": "r4", "totalMoneyEarned": 4800},
                                            {"id": "r5", "totalMoneyEarned": 3100},
                                        ],
                                    },
                                ],
                            }
                        ]
                    },
                }
            ]
        },
        # Session 1 valid final full state (contains both rolled back + real game to test filtering)
        {
            "events": [
                {
                    "type": "series-ended-game",
                    "includesFullState": True,
                    "seriesState": {"valid": True, "games": [g_rolled, g_real]},
                }
            ]
        },
        # Session 2 invalid fragment (like GRID series 2885343)
        {"events": [{"type": "grid-started-feed", "includesFullState": False, "seriesState": {}}]},
        {
            "events": [
                {
                    "type": "grid-ended-feed",
                    "includesFullState": True,
                    "seriesState": {"valid": False, "games": [g_real]},
                }
            ]
        },
    ]

    lines = [json.dumps(env) for env in envelopes]
    res = parse_series_stream(lines, series_id="999001", meta_series={"event": "LCS Test", "stage": "Finals"})

    assert res.sessions_seen == 2
    assert res.valid_sessions == 1
    assert res.invalid_sessions_skipped == 1
    assert res.rolled_back_games == 1
    assert len(res.games) == 1

    game = res.games[0]
    assert game.game_id == "g-real-1"
    assert game.patch == "16.3"
    c9 = game.teams["47351"]
    fly = game.teams["340"]
    assert c9.won is True
    assert c9.first_scuttle_side == "top"
    assert c9.first_scuttle_sec == 215
    assert c9.gold_at[14] - fly.gold_at[14] == 2700
    assert len(c9.early_kills) == 1
    assert c9.jungle_path != []
    assert len(game.draft_actions) == 4


def _maybe_data_dir() -> pathlib.Path | None:
    try:
        return resolve_data_dir()
    except FileNotFoundError:
        return None


@pytest.mark.skipif(_maybe_data_dir() is None, reason="Local GRID starter dataset not present")
def test_real_grid_cloud9_bo5_and_dual_session_series() -> None:
    data_dir = resolve_data_dir()

    # Cloud9 Kia Bo5 (5 full games)
    c9_bo5 = parse_series_file(
        data_dir / "lol" / "events_2796218_grid.jsonl.zst",
        series_id="2796218",
        meta_series={"event": "LTA North - Split 2 2025", "stage": "Playoffs"},
    )
    assert c9_bo5.valid_sessions == 1
    assert len(c9_bo5.games) == 5
    for g in c9_bo5.games:
        assert "47351" in g.teams
        assert len(g.draft_actions) == 20
        assert 14 in g.teams["47351"].gold_at

    # Official dual-session LoL caveat series 2885343 (session 1 valid 2 games, session 2 invalid)
    dual = parse_series_file(
        data_dir / "lol" / "events_2885343_grid.jsonl.zst",
        series_id="2885343",
        meta_series={"event": "LCS - Split 1 2026", "stage": "Playoffs"},
    )
    assert dual.sessions_seen == 2
    assert dual.valid_sessions == 1
    assert dual.invalid_sessions_skipped == 1
    assert len(dual.games) == 2
