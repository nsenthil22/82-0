import importlib.util
from pathlib import Path
import unittest
from unittest.mock import patch

script = Path(__file__).resolve().parents[1] / 'update-stats.py'
spec = importlib.util.spec_from_file_location('update_stats', script)
updater = importlib.util.module_from_spec(spec)
spec.loader.exec_module(updater)


class StatsRefreshTests(unittest.TestCase):
    def test_roster_season_uses_ending_year_and_rejects_mixed_seasons(self):
        self.assertEqual(updater.roster_year([{'season': '2026-27'}]), 2027)
        with self.assertRaises(ValueError):
            updater.roster_year([{'season': '2026-27'}, {'season': '2025-26'}])

    def test_incomplete_leaderboard_is_an_error(self):
        data = {'requestedSeason': {'year': 2027, 'type': {'type': 2}},
                'athletes': [], 'pagination': {'page': 1, 'pages': 2, 'count': 498}}
        with patch.object(updater, 'get_json', return_value=data), self.assertRaises(ValueError):
            updater.season_appearances(2027)

    def test_fallback_requires_confirmed_absence_and_keeps_the_source_season(self):
        player = {'id': '15', 'name': 'Test', 'experience': 0}
        seasons = {2027: {}, 2026: {'15': (0, 0)}, 2025: {'15': (11, 28)}}
        with patch.object(updater, 'player_totals', return_value={'games': 11, 'minutes': 28}) as fetch:
            identity, profile = updater.get_player(player, seasons)
        self.assertEqual((identity, profile['season'], profile['seasonLabel']), ('15', 2025, '2024–25'))
        fetch.assert_called_once_with('15', 2025, (11, 28))

        seasons[2027] = {'15': (1, 3)}
        with patch.object(updater, 'player_totals', side_effect=ValueError('Incomplete ESPN totals')) as fetch:
            with self.assertRaises(ValueError):
                updater.get_player(player, seasons)
            fetch.assert_called_once_with('15', 2027, (1, 3))

    def test_zero_attempts_are_valid_but_a_partial_team_split_is_rejected(self):
        values = {key: 0 for key in updater.FIELDS}
        values.update(games=2, minutes=9, orb=1, drb=3)
        split = {'type': 'total', 'categories': [{'stats': [
            {'name': name, 'value': values[key]} for key, name in updater.FIELDS.items()
        ]}]}
        data = {'$ref': updater.TOTALS.format(year=2027, id='15'), 'splits': split}
        with patch.object(updater, 'get_json', return_value=data):
            self.assertEqual(updater.player_totals('15', 2027, (2, 9)), values)
            with self.assertRaises(ValueError):
                updater.player_totals('15', 2027, (4, 12))
            split['type'] = 'home'
            with self.assertRaises(ValueError):
                updater.player_totals('15', 2027, (2, 9))


if __name__ == '__main__':
    unittest.main()
