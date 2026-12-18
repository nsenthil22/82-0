"""Bundle recent regular-season NBA totals for the CURRENT roster only."""
import concurrent.futures
import datetime
import json
import math
from pathlib import Path
import re
import subprocess
import tempfile

ROOT = Path(__file__).parent
LEADERS = 'https://site.web.api.espn.com/apis/common/v3/sports/basketball/nba/statistics/byathlete'
TOTALS = ('https://sports.core.api.espn.com/v2/sports/basketball/leagues/nba'
          '/seasons/{year}/types/2/athletes/{id}/statistics/0')
FIELDS = {
    'games': 'gamesPlayed', 'minutes': 'minutes', 'fgm': 'fieldGoalsMade',
    'fga': 'fieldGoalsAttempted', 'tpm': 'threePointFieldGoalsMade',
    'tpa': 'threePointFieldGoalsAttempted', 'ftm': 'freeThrowsMade',
    'fta': 'freeThrowsAttempted', 'orb': 'offensiveRebounds',
    'drb': 'defensiveRebounds', 'ast': 'assists', 'stl': 'steals',
    'blk': 'blocks', 'tov': 'turnovers', 'pf': 'fouls', 'pts': 'points',
}


def get_json(url):
    response = subprocess.run(
        ['curl', '-fLsS', '--retry', '2', '--max-time', '25', url],
        stdout=subprocess.PIPE, check=True,
    )
    return json.loads(response.stdout)


def roster_year(teams):
    seasons = {team['season'] for team in teams}
    if len(seasons) != 1:
        raise ValueError(f'Expected one season across roster feeds, got {seasons}')
    match = re.fullmatch(r'(\d{4})[-–](\d{2})', seasons.pop())
    if not match or (int(match[1]) + 1) % 100 != int(match[2]):
        raise ValueError('Invalid NBA roster season')
    return int(match[1]) + 1


def leaderboard_url(year):
    return f'{LEADERS}?season={year}&seasontype=2&isqualified=false&limit=1000'


def season_appearances(year):
    data = get_json(leaderboard_url(year))
    season = data['requestedSeason']
    if season['year'] != year or season['type']['type'] != 2:
        raise ValueError(f'ESPN returned a different season than requested for {year}')
    rows = data['athletes']
    page = data['pagination']
    if page['page'] != 1 or page['pages'] > 1 or page['count'] != len(rows):
        raise ValueError(f'Incomplete ESPN athlete list for {year}')

    names = next(c['names'] for c in data['categories'] if c['name'] == 'general')
    games, minutes = names.index('gamesPlayed'), names.index('minutes')
    appearances = {}
    for row in rows:
        identity = row['athlete']['id']
        values = next(c['values'] for c in row['categories'] if c['name'] == 'general')
        sample = (values[games], values[minutes])
        if identity in appearances or any(not math.isfinite(x) or x < 0 for x in sample):
            raise ValueError(f'Invalid ESPN appearance record for {identity} in {year}')
        appearances[identity] = sample
    return appearances


def player_totals(identity, year, sample):
    url = TOTALS.format(id=identity, year=year)
    data = get_json(url)
    split = data['splits']
    if data['$ref'].split('?')[0].replace('http://', 'https://', 1) != url or split['type'] != 'total':
        raise ValueError(f'Wrong ESPN season, player or split at {url}')
    raw = {s['name']: s['value'] for c in split['categories'] for s in c['stats']}
    totals = {key: raw[name] for key, name in FIELDS.items()}
    if any(not math.isfinite(v) or v < 0 or int(v) != v for v in totals.values()):
        raise ValueError(f'Invalid counting statistic at {url}')
    totals = {key: int(value) for key, value in totals.items()}
    if (totals['games'], totals['minutes']) != sample:
        raise ValueError(f'ESPN player and league totals disagree on games or minutes at {url}')
    if not (totals['tpm'] <= totals['tpa'] <= totals['fga'] and totals['tpm'] <= totals['fgm']
            and totals['fgm'] - totals['tpm'] <= totals['fga'] - totals['tpa']
            and totals['ftm'] <= totals['fta']):
        raise ValueError(f'Inconsistent shooting totals at {url}')
    if totals['pts'] != 2 * totals['fgm'] + totals['tpm'] + totals['ftm']:
        raise ValueError(f'Points disagree with made shots at {url}')
    return totals


def get_player(player, seasons):
    identity = player['id']
    for year, appearances in seasons.items():
        sample = appearances.get(identity)
        if sample and sample[0] > 0 and sample[1] > 0:
            totals = player_totals(identity, year, sample)
            return identity, {
                'name': player['name'], 'season': year, 'seasonLabel': f'{year-1}–{str(year)[-2:]}',
                'source': f'https://www.espn.com/nba/player/stats/_/id/{identity}', **totals,
            }
    return identity, {'name': player['name'], 'unavailable': True}


def main():
    roster_path = ROOT / 'rosters.json'
    roster_text = roster_path.read_text()
    roster = json.loads(roster_text)
    latest = roster_year(roster['teams'])
    players = [p for t in roster['teams'] for p in t['players']]
    if not players or len({p['id'] for p in players}) != len(players):
        raise ValueError('Expected unique player IDs in the roster')

    seasons = {year: season_appearances(year) for year in range(latest, latest - 3, -1)}
    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as pool:
        profiles = dict(pool.map(lambda p: get_player(p, seasons), players))
    coverage = {year: sum(p.get('season') == year for p in profiles.values()) for year in seasons}
    covered = sum(coverage.values())
    if covered < len(players) * .5:
        raise RuntimeError(f'Only {covered} valid NBA profiles; retaining previous snapshot.')
    result = {
        'fetchedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'source': 'ESPN NBA regular-season totals',
        'sources': {'seasonLeaders': [leaderboard_url(year) for year in seasons], 'playerTotals': TOTALS},
        'latestSeason': latest, 'seasonType': 'Regular season', 'coverageBySeason': coverage,
        'coverage': covered, 'rosterCount': len(players), 'players': profiles,
    }
    with tempfile.TemporaryDirectory(dir=ROOT) as directory:
        temporary = Path(directory) / 'player-stats.json'
        temporary.write_text(json.dumps(result, ensure_ascii=False, indent=2, allow_nan=False) + '\n',
                             encoding='utf-8')
        if roster_path.read_text() != roster_text:
            raise RuntimeError('Roster changed during the stats refresh; rerun with the latest roster.')
        temporary.replace(ROOT / 'player-stats.json')
    print(f'Saved {covered} NBA statistical profiles ({coverage}); {len(players)-covered} players need labeled estimates.')


if __name__ == '__main__':
    main()
