"""Unit tests for pipeline.aggregator invariants and Draft-to-Macro calculations."""

from __future__ import annotations

from pipeline.aggregator import aggregate_games
from pipeline.parser import (
    DraftActionRecord,
    ParsedGame,
    PlayerGameRecord,
    TeamGameRecord,
)


def _sample_game(
    series_id: str,
    game_num: int,
    c9_side: str,
    c9_won: bool,
    c9_jgl_champ: str,
    c9_gd14: int,
    c9_grubs: int,
) -> ParsedGame:
    opp_side = "red" if c9_side == "blue" else "blue"
    c9_players = [
        PlayerGameRecord("p1", "Thanatos", "47351", c9_side, "TOP", "Rumble", 4, 1, 5, 220, 8, 4, 13000, 22000, 720.0, 30.0, 65.0),
        PlayerGameRecord("p2", "Blaber", "47351", c9_side, "JGL", c9_jgl_champ, 5, 2, 8, 30, 190, 8, 12000, 15000, 500.0, 48.0, 75.0),
        PlayerGameRecord("p3", "Loki", "47351", c9_side, "MID", "Orianna", 3, 1, 7, 250, 10, 5, 13500, 24000, 760.0, 32.0, 70.0),
        PlayerGameRecord("p4", "Zven", "47351", c9_side, "BOT", "Varus", 4, 1, 5, 265, 6, 4, 14000, 23000, 750.0, 26.0, 64.0),
        PlayerGameRecord("p5", "Vulcan", "47351", c9_side, "SUP", "Rell", 0, 2, 12, 25, 0, 10, 8000, 7000, 220.0, 92.0, 78.0),
    ]
    opp_players = [
        PlayerGameRecord("o1", "Bwipo", "340", opp_side, "TOP", "K'Sante", 2, 3, 2, 200, 4, 3, 11000, 16000, 500.0, 24.0, 55.0),
        PlayerGameRecord("o2", "Inspired", "340", opp_side, "JGL", "Vi", 2, 4, 3, 25, 175, 6, 10500, 12000, 400.0, 42.0, 60.0),
        PlayerGameRecord("o3", "Quad", "340", opp_side, "MID", "Azir", 2, 3, 2, 240, 8, 4, 11800, 19000, 600.0, 28.0, 58.0),
        PlayerGameRecord("o4", "Massu", "340", opp_side, "BOT", "Corki", 2, 3, 2, 250, 5, 3, 12200, 20000, 640.0, 22.0, 55.0),
        PlayerGameRecord("o5", "Busio", "340", opp_side, "SUP", "Alistar", 0, 3, 6, 20, 0, 9, 7500, 6000, 190.0, 85.0, 70.0),
    ]

    c9_rec = TeamGameRecord(
        team_id="47351",
        team_name="Cloud9 Kia",
        side=c9_side,
        won=c9_won,
        kills=16 if c9_won else 7,
        deaths=7 if c9_won else 16,
        total_gold=60500,
        vision_score=228.0,
        first_blood=c9_won,
        first_tower=c9_won,
        first_tower_sec=860 if c9_won else None,
        first_dragon=not c9_won,
        first_dragon_sec=420 if not c9_won else None,
        first_voidgrub=c9_grubs >= 3,
        first_voidgrub_sec=490 if c9_grubs >= 3 else None,
        first_herald=c9_won,
        first_herald_sec=920 if c9_won else None,
        first_baron=c9_won,
        first_baron_sec=1450 if c9_won else None,
        first_atakhan=c9_won,
        first_atakhan_sec=1280 if c9_won else None,
        voidgrubs=c9_grubs,
        dragons=2,
        heralds=1 if c9_won else 0,
        barons=1 if c9_won else 0,
        atakhans=1 if c9_won else 0,
        plates_top=2,
        plates_mid=1,
        plates_bot=1,
        towers_destroyed=9 if c9_won else 3,
        baron_power_play_avg=3200.0 if c9_won else None,
        first_scuttle_side="top",
        first_scuttle_sec=218,
        jungle_start_side="bot",
        gold_at={5: 7600, 10: 16500, 14: 23000 + c9_gd14, 20: 35000, 25: 44000},
        jungle_path=[(97, 7800.0, 3200.0), (157, 4800.0, 9600.0)],
        early_kills=[{"team_id": "47351", "sec": 310, "x": 4500.0, "y": 10200.0, "first_blood": True}],
        players=c9_players,
    )
    opp_rec = TeamGameRecord(
        team_id="340",
        team_name="FlyQuest",
        side=opp_side,
        won=not c9_won,
        kills=7 if c9_won else 16,
        deaths=16 if c9_won else 7,
        total_gold=53000,
        vision_score=201.0,
        first_blood=not c9_won,
        first_tower=not c9_won,
        first_tower_sec=880 if not c9_won else None,
        first_dragon=c9_won,
        first_dragon_sec=430 if c9_won else None,
        first_voidgrub=c9_grubs < 3,
        first_voidgrub_sec=500 if c9_grubs < 3 else None,
        first_herald=not c9_won,
        first_herald_sec=940 if not c9_won else None,
        first_baron=not c9_won,
        first_baron_sec=1480 if not c9_won else None,
        first_atakhan=not c9_won,
        first_atakhan_sec=1300 if not c9_won else None,
        voidgrubs=6 - c9_grubs,
        dragons=2,
        heralds=0 if c9_won else 1,
        barons=0 if c9_won else 1,
        atakhans=0 if c9_won else 1,
        plates_top=1,
        plates_mid=1,
        plates_bot=2,
        towers_destroyed=3 if c9_won else 9,
        baron_power_play_avg=None,
        first_scuttle_side=None,
        first_scuttle_sec=None,
        jungle_start_side="top",
        gold_at={5: 7600, 10: 16200, 14: 23000, 20: 33000, 25: 42000},
        jungle_path=[(97, 6800.0, 11200.0), (157, 10200.0, 4800.0)],
        early_kills=[],
        players=opp_players,
    )

    draft = [
        DraftActionRecord(1, "ban", "340", opp_side, "Gwen"),
        DraftActionRecord(2, "ban", "47351", c9_side, "Skarner"),
        DraftActionRecord(7, "pick", "47351", c9_side, c9_jgl_champ),
        DraftActionRecord(8, "pick", "340", opp_side, "Vi"),
    ]
    return ParsedGame(
        series_id=series_id,
        game_id=f"{series_id}-g{game_num}",
        game_number=game_num,
        event="LCS - Split 2 2026",
        stage="Playoffs",
        scheduled_start="2026-06-01T20:00:00Z",
        started_at=f"2026-06-01T2{game_num}:00:00Z",
        patch="16.7",
        duration_sec=1850,
        winner_team_id="47351" if c9_won else "340",
        teams={"47351": c9_rec, "340": opp_rec},
        draft_actions=draft,
    )


def test_aggregate_games_preserves_sample_invariants_and_draft_to_macro() -> None:
    games = [
        _sample_game("s1", 1, "blue", True, "Xin Zhao", 1800, 5),
        _sample_game("s1", 2, "blue", True, "Xin Zhao", 1600, 4),
        _sample_game("s1", 3, "blue", True, "Xin Zhao", 1400, 3),
        _sample_game("s2", 1, "red", False, "Sejuani", -1000, 1),
        _sample_game("s2", 2, "red", False, "Sejuani", -1200, 0),
        _sample_game("s2", 3, "red", False, "Sejuani", -800, 1),
    ]
    overview, draft_model, scouting = aggregate_games(
        parsed_games=games,
        hygiene_stats={
            "total_series_files": 2,
            "sessions_seen": 2,
            "valid_sessions": 2,
            "invalid_sessions_skipped": 0,
            "dual_session_series_handled": 0,
            "rolled_back_games": 0,
            "unfinished_games_skipped": 0,
        },
        canonical_team_names={"47351": "Cloud9 Kia", "340": "FlyQuest"},
    )

    assert overview["dataset_meta"]["valid_games"] == 6
    assert draft_model["total_games"] == 6

    c9 = scouting["47351"]
    assert c9["summary"]["all"]["games"] == 6
    assert c9["summary"]["all"]["wins"] == 3
    assert c9["summary"]["blue"]["winrate"] == 1.0
    assert c9["summary"]["red"]["winrate"] == 0.0

    # Draft-to-Macro linkage for Xin Zhao (3/6 games, avg GD@14 = +1600 vs baseline +300 -> delta +1300)
    xin = next(d for d in c9["draft_to_macro"] if d["champion"] == "Xin Zhao")
    assert xin["games"] == 3
    assert xin["total_team_games"] == 6
    assert xin["gd14"] == 1600.0
    assert xin["baseline_gd14"] == 300.0
    assert xin["gd14_delta"] == 1300.0
    assert xin["voidgrub_delta"] > 0.0
    assert len(xin["provenance"]) == 3

    # Every How-to-Win insight must cite bounded n/N and match provenance
    assert len(c9["how_to_win"]) >= 3
    for insight in c9["how_to_win"]:
        assert 0 < insight["sample_n"] <= insight["sample_total"] == 6
        assert len(insight["provenance"]) >= 1
