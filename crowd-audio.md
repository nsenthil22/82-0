# Arena crowd integration

`ArenaCrowd` is imported from `./crowd-audio.js`. Its recording assets are
embedded by `crowd-assets.js`; it has no speech/model dependencies.

```js
const crowd = new ArenaCrowd({volume: 0.5}); // enabled by default

// Call directly inside the Play/Tipoff click, before awaiting voice loading.
await crowd.start();
// Or await crowd.unlock() in the click, then crowd.start() once play is ready.

// In the broadcast update, pass only the latest completed engine event.
// Safe to call every frame; duplicates are ignored. elapsed is game seconds.
crowd.react(game.events[snap.completed], {game, elapsed});

// Tie to actual expressive/Qwen audio playback, not generation/download status.
crowd.setDucked(true);
// Restore on playback end, cancellation and error (e.g. in a finally handler).
crowd.setDucked(false);

crowd.setVolume(0.35); // clamps finite numbers to [0, 1]; invalid input ignored
crowd.setMuted(true); // cancels reactions; retains volume and Play intent
crowd.setMuted(false); // resumes if Play intent is still active
await crowd.stop(); // immediate silence; then suspends its own AudioContext
await crowd.start(); // resume; no queued/catch-up reactions
await crowd.dispose(); // terminal: close context and remove browser listeners
```

`start()` and `unlock()` resolve `true` on success, `false` if unavailable,
blocked, cancelled, disposed, or (for start) muted/zero-volume/hidden. Call from
a user gesture to satisfy browser autoplay rules. A browser may keep its resume
promise pending until a gesture. `unlock()` opens audio without starting the bed.
Repeated `start()` calls do not stack beds. All playback stays local/offline.

Constructor options: `{volume: 0.5, muted: false, duckLevel: 0.22}`. Ducking lowers
**all** crowd sounds to 22% by default (about −13 dB); its attack time constant
is 25 ms and recovery is 180 ms. Volume and duck changes ramp smoothly. Volume
zero suspends playback; increasing it resumes only if Play intent remains active.
Keep a single crowd instance per arena. If multiple speech clips can overlap,
keep ducking enabled until the last audible clip has ended.

Read-only getters: `available`, `active`, `volume`, `muted`, `ducked`.
`lastError` holds an audio initialization/suspension error if one occurs.
`react()` returns whether a reaction was started. `setVolume`, `setMuted`, and
`setDucked` return their updated setting; `stop`/`dispose` return promises.

Call `stop()` on pause, final, arena exit, rematch or a loading cancellation.
The module also stops on `visibilitychange` to hidden and `pagehide`; it does
not resume automatically when a hidden tab returns. Call `start()` on Resume.
It owns a separate AudioContext, so suspension never suspends TTS audio.
After `dispose()`, create a fresh instance instead of reusing it.

## Completed events and mixing

`react(event, {game, elapsed})` accepts the engine's native event shape:
`index`, `end`, `period`, `score`, `points`, `shotValue`, `type`, `ftAttempt`,
`andOne`, `blocked`, `stolen`. `elapsed` must be finite simulation seconds;
`index` must be a nonnegative integer. `game` is used only as an identity token.
Keep passing the same object for a game. A different object or elapsed rewind
clears deduplication and any outstanding reactions. `react(undefined,
{game, elapsed})` can also establish/reset that identity before the first play.

The completion gate checks `event.end <= elapsed` **before reading outcomes**.
It never reads `game.events`, `game.score`, `game.duration`, or `game.winner`.
There is no final celebration, overtime prediction, look-ahead or queued audio.
Paused/muted, already-consumed, and stale events (>3 simulation seconds old)
are dropped. Pass the latest completed event after a seek, not the full history.

Ordinary scores get softer cheers and claps; threes, dunks and and-ones get the
stronger crowd. Free throws get restrained applause. Blocks and steals get a
short crowd exclamation followed by applause. Late close-game misses get a
short crowd exclamation too. During the last 120 seconds of Q4 or any overtime,
with the completed score within six points, bed/reactions grow progressively
louder (up to 1.75× / 1.65×). Period ends are calculated from basketball rules,
not the precomputed game's final duration. No home/away outcome bias.

The ambience is a 16-second crossfaded recording loop. Reactions have gentle
panning and slight playback-rate variation. A compressor and a maximum of six
reaction voices bound peaks/overlap. At high simulation speeds, at most one
reaction group starts per 650 ms of audio time; intermediate plays are dropped.

## Standalone build

The build concatenates `crowd-assets.js`, then `crowd-audio.js`, before
`app.js`. Imports and exports are removed along with the other modules.

`crowd-assets.js` is about 1.64 MB (1.56 MiB) of embedded mono 22,050 Hz PCM16 in
base64. It needs no fetch, codec, CDN, key, audio file route, or model download.
Decoded sample storage is approximately 2.34 MiB, plus browser overhead. PCM
trades a larger HTML payload for reliable offline decoding, including file URLs.

## Recording credits — retain and display in game credits

The machine-readable list is available as `ArenaCrowd.credits` (also exported
as `ARENA_CROWD_CREDITS` from `crowd-assets.js`). Each entry includes title,
author, source URL, license URL and changes. Add these credits to the app's
credits/about UI when integrating; retain the source notices in the build.

**“Free Crowd Cheering Sounds” — Gregor Quendel**, licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
[Source](https://opengameart.org/content/free-crowd-cheering-sounds) ·
[Author](https://www.gregorquendel.com/) ·
[Original ZIP](https://opengameart.org/sites/default/files/gregor_quendel_-_free_crowd_cheering_sounds_-_mp3.zip).
Downloaded 2026-09-10; the source page explicitly lists CC-BY 4.0.
Changes: mono 22,050 Hz PCM conversion, trimming, gain adjustment, 12 ms edge
fades on reactions; 800 ms crossfade on the ambience loop. Excerpts:

- Track 10, “Ambience”: 8.0–24.8 s, crossfaded to a 16.0 s loop.
- Track 04, “Strong cheering - II - Short”: 5.0–10.5 s.
- Track 06, “Soft cheering - II”: 4.0–7.5 s.

**“Applause in a large hall or church” — eXpl0it3r**, released under
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).
[Source](https://opengameart.org/content/applause-in-a-large-hall-or-church) ·
[Original WAV](https://opengameart.org/sites/default/files/applause-clapping-church-crowd-immersive.wav).
Downloaded 2026-09-10; the source page explicitly lists CC0. Changes: excerpt
4.0–6.8 s, mono 22,050 Hz PCM conversion, gain adjustment, 12 ms edge fades.

Original download SHA-256:

```text
Crowd ZIP: 4438762aceadab7bf8c89acaa5009611eefbfcdb2adda78e9c1ee0b2eaffc874
Claps WAV: 0d3bfde5a050f3c5e6685bd7f1efc7ab1d289fbad65c88c1ce9b4691228c69c9
```

These are real audience recordings, not NBA-specific arena recordings. The
short “oh!”/gasp-like effect is an envelope-shaped excerpt of the recorded
cheer, **not an independently recorded synchronized crowd gasp**. Mono ambience
and a repeating bed are intentional size compromises. No procedural noise
fallback is used because licensed recordings were accessible; if Web Audio
is unavailable, audio fails silently and gameplay can continue.
