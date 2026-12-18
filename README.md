# 82–0

A two-player browser basketball game. Reveal one shared NBA franchise each round, draft a current
player into an eligible position, and watch your teams play on an animated court.

## Run

Requires Node.js 22 or newer. No package installation is needed.

```sh
node server.mjs
```

Open http://localhost:8200. The server binds to your own computer only.

## Play

- Share one browser. Click either team name to rename it.
- Ten picks over five rounds, in snake order: **1, 2, 2, 1, 1, 2, 2, 1, 1, 2**.
- Reveal one random franchise per round. Both players choose from that same current
  roster. Five rounds use five different franchises. Choose an eligible open
  position and lock the pick. No rerolls or duplicate players.
- Each side must fill PG, SG, SF, PF and C. Random reveals always offer a legal pick.
- Enter the arena and tip off. The default speed is **10×**, so 48 minutes of
  regulation take **4 minutes 48 seconds** of active playback.
- At **1×**, the booth speaks through nearly all of each possession. **Ryan**
  delivers emotional shots, makes, misses, fouls, free throws and tactical analysis.
  Your selected voice (**Michael**, **Fenrir** or **Puck**) adds live player names
  and statistics. These are original AI voices, not real announcer recordings.
  Ryan's performances use **Qwen3-TTS 1.7B CustomVoice**, with conversational energy,
  anticipation, disappointment, celebration and emphatic shouted reactions.
  Natural performances play without pitch shifting. Close second-half lead changes
  and clutch plays receive stronger reactions; routine plays use lively calls.
- **135 bundled performances** include short tactical remarks, small connecting
  phrases, shot calls and accurate result/free-throw variants. The scheduler
  pre-decodes this bank and chooses clips using their actual audio duration.
  Whenever a voice finishes, it selects another relevant line that fits. A sentence
  may finish up to 0.6 seconds across a shot release, or 0.4 seconds across a
  possession boundary, before the next call follows. Voices never overlap or get
  cut off. Recent phrases are avoided, and results wait for completed possessions.
  Live generation cannot block ready studio commentary during quiet gaps.
- **Preview voice** demonstrates your selected voice, an excited shot call,
  a make, anticipation and a shouted lead change, with the full crowd mix and
  without advancing the saved game. AAC clips ship inside the standalone HTML.
  Rebuild the bank with `scripts/studio-voices.py`, using `.voice-venv`
  (mlx-audio 0.5.1) and the model in `.expressive-cache`. Neither the development
  dependencies nor the large studio model weights ship with the game.
- Live player names and stats use **Kokoro**, downloading a roughly 92 MB model
  plus its engine on first use, then generating on the device in a background
  worker. Names and optional stats are prepared four possessions ahead. They
  retain Kokoro's vocal limitations; most spoken calls use the expressive bank.
  No API key or subscription is needed. Future statistics never enter spoken
  analysis. Pausing, switching tabs, or faster playback cancels commentary.
- Actual recorded **arena crowd**, cheers and applause are enabled by default.
  A separate volume slider and crowd mute control are saved across reloads. Crowd
  audio ducks under speech, reacts to completed plays and grows in close finishes.
  It stops on pause, navigation, tab hiding and shortly after the final horn.
  Fast speeds only react to the newest completed event, with bounded overlap.
  Recording sources, licenses and edits appear under **Audio credits** in the game;
  see `crowd-audio.md` for provenance and the embedding workflow.
- Controls include pause, 1×/5×/10×/20×/100× speed, sound, and **Rematch**. Space pauses or
  resumes when focus is outside a button or input. Switching tabs pauses play.
- **Rematch** keeps both lineups and generates a new game with fresh randomness.
  It preserves your speed setting; reloading instead resumes the existing match.
- Tied regulation games continue into five-minute overtime periods until settled.
- Use **Restart draft** in the arena to clear both lineups and play again.
- Progress saves in this browser. Reloading a started game restores it paused.

The court players have oversized photographic cutout heads and tiny animated
feet, with team-colored name labels. No bodies, jerseys, circles or outlines.

## Current player data

`rosters.json` contains **526 players on the 2026–27 NBA rosters as of December 16, 2026**.
The draft uses ESPN player IDs and team details, with membership checked against
the official NBA rosters for all 30 franchises. Every selectable player comes
from that snapshot.

`data.js` applies specific basketball position profiles where available and uses
the feed's position groups for remaining players: G = PG/SG, F = SF/PF, C = C.
Every card states its allowed positions. Ratings are original game estimates;
unprofiled players receive position-based estimates. Ratings are not official
NBA/2K ratings or statistical predictions. All five starters stay in the game;
the arcade simulation has shooting fouls but no substitutions or foul-outs.

## Simulation and statistics

`player-stats.json` bundles **2026–27 NBA regular-season totals** from ESPN
through the December 15 games.
Traded players carry their totals across every team they played for that season.
For players without current-season minutes, the game uses their most recent
available totals from the previous two seasons, then a labeled estimate.
The **Roster & stats** panel reports the snapshot date and coverage. Selecting a
player shows the source season, games played, points, rebounds, assists and shot
attempts per game, shooting percentages, and a link to ESPN.

The possession model uses per-minute shot attempts, free throws and turnovers to
allocate offensive opportunities. Two-/three-point attempt shares and make rates
come from that player's statistics, with small samples smoothed toward position
and skill estimates. Lineup usage is normalized because teammates share a limited
number of possessions. Assists, offensive/defensive rebounds, steals, blocks and
fouls use separate measured tendencies. Actual makes and possession outcomes are
sampled independently, with mild random game-to-game form and role variation.

Possessions now select pick-and-rolls, post-ups, off-ball screens, backdoor cuts,
drive-and-kick passes, fast breaks and putbacks. Changes of possession show a collection/outlet, a run through midcourt with
wide wings and a trailing big, then half-court setup. Runners accelerate through
waypoints instead of stopping at each one; their feet follow their movement speed.
Players follow continuous movement paths, defenders help and close out, and the ball ends with the actual rebounder,
stealer or inbounder. Teams switch baskets at halftime. Threes release beyond the
NBA-distance arc or corner line; the box score reports team three-point volume.

Player three-point attempt rates remain the baseline, with a modest spacing boost
for established shooters and more urgent threes when trailing late. Shot zones
and defensive contests alter accuracy around each player’s statistical baseline.
These tactical and location adjustments are modeled estimates, not downloaded
tracking data. And-ones, offensive fouls, team-foul bonuses (including overtime
and the final two minutes), and 14-second offensive-rebound resets are included. The model targets roughly NBA possession
pace, but is an arcade game rather than a calibrated prediction service. There
are no substitutions, foul-outs, injuries or timeouts.

Every new match gets a fresh cryptographic random seed. Saved games retain that
seed so reloading resumes the same game; changing speed cannot alter outcomes.
A simulation or statistics update retains valid drafted lineups and starts a fresh game.
Refresh both snapshots in this order using Python 3 and curl with internet access.

```sh
python3 update-rosters.py
python3 update-stats.py
```

The stats updater selects the season from the roster, fetches fresh in-season
totals, and validates the numbers before replacing the bundled snapshot.

Headshots and franchise logos load from ESPN's CDN, and fonts from Google Fonts.
The game and bundled rosters work without these assets; missing court portraits
fall back to initials. The roster snapshot does not update itself during a draft.

The updater validates all 30 rosters and checks for duplicate player identities
before replacing the snapshot. Refresh the browser after an update. A saved
lineup that is no longer valid for the new roster resets to a new draft.

## Publish

Build a standalone page containing the roster, statistics and simulation:

```sh
node scripts/build.mjs
```

This writes a self-contained `dist/index.html` you can deploy to any static host, and creates `82-0.zip`. Statistics do not require an API request during
play; only portraits, logos and fonts use external assets.

## Verification

```sh
node --test tests/*.test.mjs
python3 -B -m unittest discover -s tests -p 'test_*.py'
```

Checks include current-roster membership, exclusion of retired stars, exact snake
order, franchise restrictions, unique players, legal positions, 500 randomized
complete drafts, 300 simulated full games, quarter and overtime timing, score and
box-score reconciliation, reproducible saved-game resume and fresh-match variation, and saved-draft validation.

This is a fan-made project, unaffiliated with the NBA or ESPN.

## Neural speech credits and development

The game loads [Kokoro.js 1.2.1](https://github.com/hexgrad/kokoro/tree/main/kokoro.js)
from jsDelivr and the public
[Kokoro-82M-v1.0 ONNX model](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX)
from Hugging Face. Kokoro code and model weights are Apache-2.0 licensed. The runtime
uses Transformers.js and ONNX Runtime Web. Live speech runs in the browser; player
names and commentary text are not sent to a speech service. Internet access is
needed to load the model, voice embeddings and runtime if they are not cached.

The single-file build includes all three preview clips. To regenerate them locally,
install the development dependencies with `npm install`, then run
`node scripts/voice-samples.mjs`. This downloads the model into `.voice-cache` and
writes the samples plus `voice-previews.js`. Normal game serving and building do
not require that step. Generated preview audio is the same model and speaker
selection used for live commentary. The voices are not celebrity impersonations.
