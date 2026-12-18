"""Refresh NBA team rosters with ESPN player IDs. No dependencies required."""
import concurrent.futures
import datetime
import json
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata

BASE = 'https://site.api.espn.com/apis/site/v2/sports/basketball/nba'
NBA = 'https://www.nba.com'

def fetch(url):
    args = ['curl', '-fLsS', '--retry', '2', '--max-time', '30']
    if url.startswith(NBA + '/'):
        args.extend(['--user-agent', 'Mozilla/5.0', '--referer', NBA + '/'])
    return subprocess.run([*args, url], check=True, capture_output=True, text=True).stdout

def player_name_key(name):
    name = re.sub(r'\s+(?:Jr\.?|Sr\.?|II|III|IV)$', '', name, flags=re.IGNORECASE)
    return ''.join(c for c in unicodedata.normalize('NFKD', name).casefold() if c.isalnum())

def get_roster(item, official_urls):
    team = item['team']
    data = json.loads(fetch(f'{BASE}/teams/{team["id"]}/roster'))
    espn_players = data['athletes']
    season = data['season']['displayName']
    slug = {'76ers': 'sixers', 'Trail Blazers': 'blazers'}.get(team['name'], team['name'].lower())
    official_url = official_urls[slug]
    page = fetch(official_url)
    embedded = re.search(r'<script id="__NEXT_DATA__"[^>]*>(.*?)</script>', page, re.DOTALL)
    if embedded is None:
        raise ValueError(f'NBA roster data missing from {official_url}')
    official = json.loads(embedded.group(1))['props']['pageProps']['team']
    rows = official['roster']
    if len(rows) < 5 or len(espn_players) < 5:
        raise ValueError(f'Incomplete roster: {team["displayName"]}')
    if any(str(row['TeamID']) != str(official['id']) or str(row['SEASON']) != season[:4] for row in rows):
        raise ValueError(f'NBA team or season mismatch at {official_url}')
    # NBA rosters remove waived and expired-contract players that ESPN may still list.
    nba_names = {player_name_key(row['PLAYER']) for row in rows}
    athletes = [a for a in espn_players if player_name_key(a['displayName']) in nba_names]
    matched_names = {player_name_key(a['displayName']) for a in athletes}
    if matched_names != nba_names or len(athletes) != len(rows) or len(nba_names) != len(rows):
        raise ValueError(f'Unable to match every NBA player to a unique ESPN ID at {official_url}: {nba_names - matched_names}')
    return {
        'id': team['id'], 'abbr': team['abbreviation'],
        'city': team['location'], 'name': team['name'],
        'color': '#' + team.get('color', '899b78'),
        'logo': next((l['href'] for l in team.get('logos', []) if 'default' in l.get('rel', [])), ''),
        'source': f'{BASE}/teams/{team["id"]}/roster',
        'officialSource': official_url,
        'season': season,
        'players': [{
            'id': a['id'], 'name': a['displayName'],
            'position': a['position']['abbreviation'],
            'number': a.get('jersey', ''),
            'height': a.get('displayHeight', ''),
            'experience': a.get('experience', {}).get('years', 0),
            'headshot': a.get('headshot', {}).get('href', ''),
        } for a in athletes],
    }

if __name__ == '__main__':
    teams = json.loads(fetch(f'{BASE}/teams?limit=40'))['sports'][0]['leagues'][0]['teams']
    official_paths = re.findall(r'href="(/team/\d+/[a-z0-9-]+)"', fetch(NBA + '/teams'))
    official_urls = {path.rsplit('/', 1)[1]: NBA + path for path in official_paths}
    if len(teams) != 30 or len(official_urls) != 30:
        raise ValueError('Expected 30 NBA franchises')
    with concurrent.futures.ThreadPoolExecutor(max_workers=6) as pool:
        rosters = list(pool.map(lambda item: get_roster(item, official_urls), teams))
    seen = set()
    for team in rosters:
        for player in team['players']:
            if player['id'] in seen:
                raise ValueError(f'Duplicate active roster entry: {player["name"]}')
            seen.add(player['id'])
    snapshot = {'fetchedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'source': 'NBA.com team rosters and ESPN public roster API', 'teams': rosters}
    destination = Path(__file__).parent / 'rosters.json'
    with tempfile.TemporaryDirectory(dir=destination.parent) as stage:
        temporary = Path(stage) / destination.name
        temporary.write_text(json.dumps(snapshot, ensure_ascii=False, indent=2), encoding='utf-8')
        temporary.replace(destination)
    print(f'Saved {len(seen)} current players across {len(rosters)} franchises to {destination}')
