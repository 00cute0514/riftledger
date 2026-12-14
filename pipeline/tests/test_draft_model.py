"""Unit tests for the transparent Fearless Draft probability & recommendation engine."""

from __future__ import annotations

from pipeline.draft_model import (
    bayesian_winrate,
    collect_fearless_locks,
    evaluate_draft,
    recommend_next_picks,
)


def _mock_model_data() -> dict:
    return {
        "blue_side_winrate": 0.52,
        "champions": {
            "Rumble": {"wins": 42, "games": 60, "primary_role": "TOP"},
            "K'Sante": {"wins": 22, "games": 55, "primary_role": "TOP"},
            "Xin Zhao": {"wins": 38, "games": 58, "primary_role": "JGL"},
            "Vi": {"wins": 26, "games": 52, "primary_role": "JGL"},
            "Orianna": {"wins": 35, "games": 54, "primary_role": "MID"},
            "Azir": {"wins": 28, "games": 56, "primary_role": "MID"},
            "Varus": {"wins": 36, "games": 60, "primary_role": "BOT"},
            "Rell": {"wins": 34, "games": 55, "primary_role": "SUP"},
        },
        "synergies": {
            "Orianna||Xin Zhao": {"wins": 14, "games": 18},
            "Rell||Rumble": {"wins": 12, "games": 16},
        },
        "counters": {
            "Rumble>>K'Sante": {"wins": 13, "games": 16},
            "Xin Zhao>>Vi": {"wins": 11, "games": 15},
        },
        "teams": {
            "47351": {
                "champion_pool_map": {
                    "Xin Zhao": {"wins": 10, "games": 12},
                    "Rumble": {"wins": 8, "games": 10},
                },
                "top_signature_champions": ["Xin Zhao", "Rumble", "Orianna", "Varus"],
            },
            "340": {
                "champion_pool_map": {
                    "Vi": {"wins": 3, "games": 10},
                },
                "top_signature_champions": ["Vi", "Azir", "K'Sante"],
            },
        },
    }


def test_fearless_locks_accumulate_across_games_1_to_3() -> None:
    prior = [
        {"blue_picks": ["Rumble", "Xin Zhao"], "red_picks": ["K'Sante", "Vi"]},
        {"blue_picks": ["Orianna", "Varus"], "red_picks": ["Azir", "Rell"]},
    ]
    locks = collect_fearless_locks(prior)
    assert locks == {"Rumble", "Xin Zhao", "K'Sante", "Vi", "Orianna", "Varus", "Azir", "Rell"}


def test_evaluate_draft_respects_bounds_and_directional_signals() -> None:
    model = _mock_model_data()
    empty = evaluate_draft([], [], "47351", "340", set(), model)
    assert 0.51 <= empty.blue_win_prob <= 0.53
    assert abs((empty.blue_win_prob + empty.red_win_prob) - 1.0) < 1e-6

    strong_blue = evaluate_draft(
        ["Rumble", "Xin Zhao", "Orianna"],
        ["K'Sante", "Vi"],
        "47351",
        "340",
        set(),
        model,
    )
    assert strong_blue.blue_win_prob > empty.blue_win_prob + 0.08
    assert strong_blue.components_pp["pair_synergy"] > 0.0
    assert strong_blue.components_pp["matchup_counters"] > 0.0
    assert len(strong_blue.active_synergies) == 1
    assert len(strong_blue.active_counters) == 2

    # Fearless locks hurting Red's top signatures increase Blue's winrate
    red_pinched = evaluate_draft([], [], "47351", "340", {"Vi", "Azir", "K'Sante"}, model)
    assert red_pinched.components_pp["fearless_pressure"] > 0.0
    assert red_pinched.blue_win_prob > empty.blue_win_prob


def test_recommend_next_picks_excludes_bans_picks_and_fearless_locks() -> None:
    model = _mock_model_data()
    recs = recommend_next_picks(
        side_to_pick="blue",
        blue_picks=["Xin Zhao"],
        red_picks=["K'Sante"],
        bans={"Rumble"},
        prior_locks={"Orianna"},
        blue_team_id="47351",
        red_team_id="340",
        model_data=model,
        limit=5,
    )
    names = {r["champion"] for r in recs}
    assert not (names & {"Xin Zhao", "K'Sante", "Rumble", "Orianna"})
    assert len(recs) > 0
    assert bayesian_winrate(10, 10) < 1.0
