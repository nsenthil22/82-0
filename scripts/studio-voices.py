"""Build original, emotion-directed basketball studio performances.

Run .voice-venv/bin/python -u scripts/studio-voices.py with mlx-audio==0.5.1
and the downloaded .expressive-cache model. Existing WAVs are preserved.
--only ID [ID ...] explicitly replaces selected performances.
--rebuild-only refreshes AAC and duration metadata without loading MLX/Metal.
Only the generated audio bank ships with the game, not the ML model.
"""
import argparse
import base64
from collections import Counter
import json
import math
import shutil
import subprocess
from pathlib import Path
import time
import wave

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'voice-samples/studio'
MODEL = 'mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit'
DIRECTIONS = {
    'analysis': 'VOICE ACTING: an animated American basketball color commentator talking LIVE to his partner. Invest real feeling in this quick insight! Bright, emphatic rises on key words, crisp consonants, a quick conversational bounce, then a decisive falling finish. Sound involved, spontaneous and eager, with the smile audible in your voice. Fast natural sports conversation in one breath. Speak energetically without shouting. No lecture cadence or long dramatic pauses.',
    'banter': 'VOICE ACTING: a lively American basketball broadcaster talking to his colleague during live action. Warm, alert, playful and emotionally engaged! Punch the important word with a strong natural rise, vary the emphasis, and land the last word cleanly. Brisk, snappy, fast conversational rhythm with real personality. One quick breath, no drawn out syllables or pauses. Energetic speaking voice, without shouting.',
    'build': 'VOICE ACTING: an American basketball broadcaster caught up in live anticipation! Sound urgent, intent and excited about what comes next. Start immediately, drive the phrase forward with emphatic rising inflection and quick clipped rhythm. Let the suspense and eagerness be audible. A compact breath of live sports commentary, without shouting or stretching syllables. No long pauses.',
    'shot': 'VOICE ACTING: a passionate American basketball play by play broadcaster calling a shot IN FLIGHT! SHOUT this very brief exclamation with a sudden burst of excitement and a strong emphatic rise! Fast, explosive, spontaneous sports delivery. One quick breath, sharp attack, decisive finish. Feel the anticipation. No drawn out vowels, no added words or celebratory sounds.',
    'highlight': 'VOICE ACTING: an American basketball commentator reacting LIVE with delight! Sound thrilled, emotionally involved and spontaneously excited. Punch the exclamation, give the next words an emphatic natural rise and fall, then finish briskly. A bright, quick conversational burst with a smile and real feeling. Energetic speaking voice, without shouting. No drawn out words or long pauses.',
    'clutch': 'A basketball commentator completely losing his composure with joy at a dramatic last-second play! SHOUT the exclamations with explosive excitement and disbelief! A passionate, breathless, full-throated celebration. Strongly rising and falling inflection, emphatic stressed words. Sound like you just witnessed something incredible.',
    'disappointment': 'VOICE ACTING: an American basketball commentator reacting spontaneously with clear frustration and disappointment. Punch the opening word with an emotional catch, then let the voice fall sharply with a rueful, almost disbelieving finish. Brisk, expressive live sports conversation, one quick breath. No shouting, slow lament, added gasp, or extended pauses.',
    'celebration': 'An American basketball commentator at the final horn of a thrilling close game. Triumphant, exhilarated and breathless. Exclaim excitedly, then let the voice settle warmly. Strong natural inflection.',
}


def duration_seconds(source):
    with wave.open(str(source), 'rb') as wav:
        if wav.getnchannels() != 1 or wav.getsampwidth() != 2:
            raise ValueError(f'Expected mono PCM16 WAV: {source.name}')
        duration = wav.getnframes() / wav.getframerate()
    if not .35 < duration < 15:
        raise ValueError(f'Invalid WAV duration: {source.name}: {duration:.3f}s')
    return duration


def build_bank(lines):
    # Read duration from PCM, not compressed byte size or a word-count estimate.
    # Round upwards so selection never underestimates the WAV duration.
    bank = {}
    durations = []
    for line in lines:
        source = OUT / (line['id'] + '.wav')
        duration = duration_seconds(source)
        if duration > line.get('maxDuration', 15):
            raise ValueError(f"{line['id']}: {duration:.3f}s exceeds its duration limit")
        encoded = source.with_suffix('.m4a')
        if not encoded.exists() or encoded.stat().st_mtime < source.stat().st_mtime:
            subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '64000',
                            str(source), str(encoded)], check=True)
        bank[line['id']] = {
            **line, 'speaker': 'Ryan', 'duration': math.ceil(duration * 1000) / 1000,
            'audio': base64.b64encode(encoded.read_bytes()).decode(),
        }
        durations.append(duration)
    # Publish a complete bank atomically, even if generation was interrupted.
    destination = ROOT / 'studio-calls.js'
    temporary = OUT / 'studio-calls.js.tmp'
    temporary.write_text(
        '// Original AI performances generated with Qwen3-TTS (Apache-2.0).\n'
        '// Rebuild: scripts/studio-voices.py. Audio is AAC; duration is WAV seconds, rounded up to 0.001s.\n'
        'export const STUDIO_CALLS = ' + json.dumps(bank, separators=(',', ':')) + ';\n'
    )
    temporary.replace(destination)
    print(f'Built studio-calls.js: {len(bank)} expressive clips, '
          f'{min(durations):.3f}-{max(durations):.3f}s, {destination.stat().st_size:,} bytes.', flush=True)
    print('Kinds: ' + json.dumps(dict(sorted(Counter(line['kind'] for line in lines).items()))), flush=True)


def generate(pending):
    # Metadata-only builds work without the Metal runtime.
    import mlx.core as mx
    import numpy as np
    from mlx_audio.tts.utils import load_model

    print(f'Loading expressive studio model for {len(pending)} performances...', flush=True)
    model = load_model(str(ROOT / '.expressive-cache'))
    mx.random.seed(820097)
    total = len(pending)
    complete = 0
    for attempt in range(3):
        retry = []
        for first in range(0, len(pending), 3):
            batch = pending[first:first + 3]
            started = time.monotonic()
            instructions = []
            for line in batch:
                direction = DIRECTIONS[line['energy']]
                if 'maxDuration' in line:
                    direction += (f" Deliver the complete line in under {line['maxDuration']} seconds, "
                                  'as one fast natural phrase. Say only the supplied words.')
                if attempt:
                    direction += (' Tighter timing: start at once, speak briskly without a pause, '
                                  'and finish immediately after the final word. Keep the emotion!')
                instructions.append(direction)
            max_tokens = 120 if all('maxDuration' in line for line in batch) else 220
            for result in model.batch_generate(
                texts=[line['text'] for line in batch],
                voices=['ryan'] * len(batch), instructs=instructions,
                lang_code='English', temperature=.85, max_tokens=max_tokens,
                repetition_penalty=1.08, verbose=False,
            ):
                line = batch[result.sequence_idx]
                audio = np.asarray(result.audio, dtype=np.float32).reshape(-1).copy()
                rate = result.sample_rate
                if not len(audio) or not np.all(np.isfinite(audio)):
                    raise ValueError('Invalid generated audio: ' + line['id'])
                # Trim only leading/trailing padding, retaining natural breaths.
                # Emotion comes from acting: no pitch shifts or speed changes.
                audible = np.flatnonzero(np.abs(audio) > .006)
                if len(audible):
                    audio = audio[max(0, audible[0] - int(rate * .05)):
                                  audible[-1] + int(rate * .10) + 1]
                duration = len(audio) / rate
                limit = line.get('maxDuration', 15)
                if not .35 < duration <= limit or not len(audible):
                    print(f"RETRY {line['id']}: {duration:.3f}s; limit {limit:.1f}s "
                          f'(attempt {attempt + 1}/3)', flush=True)
                    retry.append(line)
                    continue
                peak = np.max(np.abs(audio))
                audio *= min(1.8, .87 / max(peak, .001))
                target = OUT / (line['id'] + '.wav')
                temporary = target.with_suffix('.wav.tmp')
                with wave.open(str(temporary), 'wb') as wav:
                    wav.setnchannels(1)
                    wav.setsampwidth(2)
                    wav.setframerate(rate)
                    wav.writeframes((np.clip(audio, -1, 1) * 32767).astype('<i2').tobytes())
                temporary.replace(target)
                complete += 1
                print(f"[{complete}/{total}] {line['id']}: {duration:.3f}s "
                      f'({time.monotonic() - started:.1f}s generation)', flush=True)
            mx.clear_cache()
        pending = retry
        if not pending:
            return
    raise ValueError('Duration limits still unmet; shorten these lines or use --only: '
                     + ', '.join(line['id'] for line in pending))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    options = parser.add_mutually_exclusive_group()
    options.add_argument('--only', nargs='+', metavar='ID', help='Regenerate only these exact IDs')
    options.add_argument('--rebuild-only', action='store_true', help='Rebuild metadata and AAC without MLX')
    args = parser.parse_args()
    lines = json.loads((ROOT / 'scripts/studio-lines.json').read_text())
    by_id = {line['id']: line for line in lines}
    if len(by_id) != len(lines):
        raise ValueError('Duplicate studio line IDs')
    for line in lines:
        if line['energy'] not in DIRECTIONS:
            raise ValueError('Unknown performance direction: ' + line['energy'])
    if not shutil.which('afconvert'):
        raise RuntimeError('afconvert is required for the AAC studio bank')
    OUT.mkdir(parents=True, exist_ok=True)
    if args.only:
        unknown = set(args.only) - by_id.keys()
        if unknown:
            parser.error('Unknown IDs: ' + ', '.join(sorted(unknown)))
        pending = [line for line in lines if line['id'] in args.only]
    else:
        pending = [line for line in lines if not (OUT / (line['id'] + '.wav')).exists()]
    if pending and args.rebuild_only:
        parser.error('Missing WAVs: ' + ', '.join(line['id'] for line in pending))
    if pending:
        generate(pending)
    build_bank(lines)


if __name__ == '__main__':
    main()
