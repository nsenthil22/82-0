import {ARENA_CROWD_ASSETS, ARENA_CROWD_CREDITS} from './crowd-assets.js';

/**
 * Recorded, offline arena crowd. See crowd-audio.md for integration/credits.
 *
 * const crowd = new ArenaCrowd(); // enabled, volume 0.5, no autoplay
 * await crowd.start();           // call directly from a Play/Tipoff gesture
 * crowd.react(game.events[snap.completed], {game, elapsed});
 * crowd.setDucked(true);         // while Qwen/other commentary is audible
 * crowd.setDucked(false);        // on speech end, cancellation, AND error
 * crowd.stop();                  // pause/leave arena/final; start() to resume
 *
 * Only react() reads outcomes, AFTER verifying event.end <= elapsed. `game`
 * is an identity token only: no reads of its score, duration, winner or events.
 * start()/unlock() resolve boolean; blocked audio never rejects into the app.
 * AudioContext belongs exclusively to this crowd, never to the announcer.
 */
export class ArenaCrowd {
  static credits = ARENA_CROWD_CREDITS;

  constructor({volume = 0.5, muted = false, duckLevel = 0.22} = {}) {
    this._volume = arenaCrowdClamp(volume, 0.5);
    this._muted = Boolean(muted);
    this._duckLevel = arenaCrowdClamp(duckLevel, 0.22);
    this._ducked = false;
    this._wanted = false;
    this._disposed = false;
    this._generation = 0;
    this._context = null;
    this._buffers = null;
    this._voices = new Set();
    this._pendingSuspend = null;
    this._game = null;
    this._lastElapsed = -Infinity;
    this._lastIndex = -1;
    this._lastReactionAt = -Infinity;
    this._intensity = 1;
    this.lastError = null;
    this._onHidden = () => { if (globalThis.document?.hidden) this.stop(); };
    this._onPageHide = () => this.stop();
    globalThis.document?.addEventListener('visibilitychange', this._onHidden);
    globalThis.window?.addEventListener('pagehide', this._onPageHide);
  }

  get available() { return !this._disposed && Boolean(globalThis.AudioContext || globalThis.webkitAudioContext); }
  get volume() { return this._volume; }
  get muted() { return this._muted; }
  get ducked() { return this._ducked; }
  get active() {
    return this._wanted && !this._muted && this._volume > 0 &&
      this._context?.state === 'running' && [...this._voices].some(v => v.bed);
  }

  _ensureAudio() {
    if (this._context) return this._context;
    const Context = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Context || this._disposed) return null;
    const context = new Context();
    this._context = context;
    this._bedGain = context.createGain();
    this._bedGain.gain.value = 0.24 * this._intensity;
    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass'; lowpass.frequency.value = 3400;
    const highpass = context.createBiquadFilter();
    highpass.type = 'highpass'; highpass.frequency.value = 100;
    this._limiter = context.createDynamicsCompressor();
    this._limiter.threshold.value = -8;
    this._limiter.knee.value = 6;
    this._limiter.ratio.value = 8;
    this._limiter.attack.value = 0.003;
    this._limiter.release.value = 0.2;
    this._master = context.createGain();
    this._master.gain.value = this._muted ? 0 : this._volume;
    this._duck = context.createGain();
    this._duck.gain.value = this._ducked ? this._duckLevel : 1;
    this._bedGain.connect(lowpass).connect(highpass).connect(this._limiter);
    this._limiter.connect(this._master).connect(this._duck).connect(context.destination);
    this._graph = [this._bedGain, lowpass, highpass, this._limiter, this._master, this._duck];
    return context;
  }

  /** Unlock without starting the bed; invoke in a user gesture before awaiting TTS. */
  async unlock() {
    if (this._disposed) return false;
    const generation = this._generation;
    try {
      const context = this._ensureAudio();
      if (!context) return false;
      // Issue resume synchronously inside the gesture, even during a prior stop.
      const resumed = context.resume();
      await Promise.all([resumed, this._pendingSuspend]);
      if (this._disposed || generation !== this._generation) return false;
      // A preceding asynchronous suspend may have completed after resume.
      if (context.state !== 'running') await context.resume();
      return !this._disposed && generation === this._generation && context.state === 'running';
    } catch (error) {
      this.lastError = error;
      return false;
    }
  }

  /** Start/resume the light bed. Calling repeatedly does not layer extra loops. */
  async start() {
    if (this._disposed || globalThis.document?.hidden) return false;
    this._wanted = true;
    if (this._muted || this._volume === 0) return false;
    if (this.active) return true;
    const generation = ++this._generation;
    if (!await this.unlock() || generation !== this._generation || !this._wanted) return false;
    try {
      this._buffers ??= Object.fromEntries(Object.entries(ARENA_CROWD_ASSETS).map(([name, asset]) => {
        const bytes = atob(asset.pcm16);
        const buffer = this._context.createBuffer(1, bytes.length / 2, asset.sampleRate);
        const samples = buffer.getChannelData(0);
        for (let i = 0; i < samples.length; i++) {
          const value = bytes.charCodeAt(i * 2) | bytes.charCodeAt(i * 2 + 1) << 8;
          samples[i] = (value >= 32768 ? value - 65536 : value) / 32768;
        }
        return [name, buffer];
      }));
      this._master.gain.setValueAtTime(0, this._context.currentTime);
      arenaCrowdRamp(this._master.gain, this._volume, this._context.currentTime, 0.12);
      this._play('bed', {bed: true, offset: Math.random() * this._buffers.bed.duration});
      this.lastError = null;
      return true;
    } catch (error) {
      this.lastError = error;
      this.stop();
      return false;
    }
  }

  /** Immediately cancel all current/scheduled sounds and suspend our context. */
  stop() {
    this._wanted = false;
    this._generation++;
    return this._silence();
  }

  _silence() {
    this._generation++;
    for (const voice of [...this._voices]) this._removeVoice(voice);
    this._lastReactionAt = -Infinity;
    const context = this._context;
    if (!context || context.state === 'closed') return Promise.resolve();
    this._pendingSuspend = context.suspend().catch(error => { this.lastError = error; });
    return this._pendingSuspend;
  }

  setVolume(value) {
    this._volume = arenaCrowdClamp(value, this._volume);
    if (this._volume === 0) this._silence();
    else if (this._wanted && !this._muted && !this.active) void this.start();
    else if (this._master) arenaCrowdRamp(this._master.gain, this._muted ? 0 : this._volume, this._context.currentTime, 0.035);
    return this._volume;
  }

  /** Mute preserves volume and Play intent; unmute resumes only if still playing. */
  setMuted(muted) {
    this._muted = Boolean(muted);
    if (this._muted) this._silence();
    else if (this._wanted) void this.start();
    return this._muted;
  }

  /** Both the bed and every reaction duck; safe before audio initialization. */
  setDucked(ducked) {
    this._ducked = Boolean(ducked);
    if (this._duck) arenaCrowdRamp(this._duck.gain, this._ducked ? this._duckLevel : 1, this._context.currentTime, this._ducked ? 0.025 : 0.18);
    return this._ducked;
  }

  /**
   * Native engine event; REQUIRED finite elapsed in simulation seconds.
   * Returns true if a reaction started. Future, duplicate, stale (>3 simulation
   * seconds), paused and rate-limited events are dropped, never queued.
   * Pass the same game object each frame; rematches and rewinds reset deduping.
   */
  react(event, {game = null, elapsed} = {}) {
    if (this._disposed || !Number.isFinite(elapsed) || elapsed < 0) return false;
    if (game !== this._game || elapsed < this._lastElapsed) {
      this._game = game;
      this._lastIndex = -1;
      this._lastReactionAt = -Infinity;
      this._intensity = 1;
      for (const voice of [...this._voices]) if (!voice.bed) this._removeVoice(voice);
      if (this._bedGain) arenaCrowdRamp(this._bedGain.gain, 0.24, this._context.currentTime, 0.3);
    }
    this._lastElapsed = elapsed;
    // Do not inspect points/score/type/blocked/stolen before this completion gate.
    if (!event || !Number.isFinite(event.end) || event.end < 0 || event.end > elapsed ||
        !Number.isInteger(event.index) || event.index < 0 || event.index <= this._lastIndex) return false;
    this._lastIndex = event.index;
    const clutch = arenaCrowdClutch(event, elapsed);
    this._intensity = 1 + clutch * 0.75;
    if (this._bedGain) arenaCrowdRamp(this._bedGain.gain, 0.24 * this._intensity, this._context.currentTime, 0.35);
    if (!this.active || elapsed - event.end > 3) return false;
    const scoring = Number.isFinite(event.points) && event.points > 0;
    const defense = event.blocked || event.stolen;
    if (!scoring && !defense && !(clutch && (event.shotValue > 0 || event.ftAttempt > 0))) return false;
    const now = this._context.currentTime;
    if (now - this._lastReactionAt < 0.65) return false;
    this._lastReactionAt = now;
    const energy = 1 + clutch * 0.65;
    if (defense) {
      // Short real crowd exclamation, shaped as an "oh!", then applause.
      // This is an edit of the cheer recording, not a separate isolated gasp.
      this._play('cheer', {gain: 0.8 * energy, offset: 0.8, duration: 0.75, attack: 0.035});
      this._play('clap', {gain: 0.5 * energy, delay: 0.18, duration: 1.9});
    } else if (scoring) {
      const highlight = event.shotValue === 3 || event.type === 'dunk' || event.andOne;
      const freeThrow = event.ftAttempt > 0 && !event.andOne;
      if (!freeThrow) this._play(highlight ? 'cheer' : 'soft', {gain: (highlight ? 0.95 : 0.65) * energy, duration: highlight ? 3.8 : 2.5});
      this._play('clap', {gain: (freeThrow ? 0.55 : 0.4) * energy, delay: freeThrow ? 0 : 0.12, duration: freeThrow ? 1.7 : 2.2});
    } else {
      this._play('soft', {gain: 0.65 * energy, offset: 0.4, duration: 0.65, attack: 0.035});
    }
    return true;
  }

  _play(name, {bed = false, gain = 1, offset = 0, duration, delay = 0, attack = 0.08} = {}) {
    const context = this._context;
    const buffer = this._buffers[name];
    // Bound overlap at fast simulation speeds; no reaction backlog or timers.
    if (!bed) {
      const reactions = [...this._voices].filter(v => !v.bed);
      if (reactions.length >= 6) this._removeVoice(reactions[0]);
    }
    const source = context.createBufferSource();
    const envelope = context.createGain();
    source.buffer = buffer;
    source.loop = bed;
    const voice = {source, envelope, bed, panner: null};
    const start = context.currentTime + delay;
    let stopAt = null;
    if (bed) {
      envelope.gain.value = 1;
      source.connect(envelope).connect(this._bedGain);
    } else {
      const rate = 0.97 + Math.random() * 0.06;
      source.playbackRate.value = rate;
      const length = Math.min(duration ?? buffer.duration, (buffer.duration - offset) / rate);
      envelope.gain.setValueAtTime(0, start);
      envelope.gain.linearRampToValueAtTime(gain, start + Math.min(attack, length * 0.2));
      envelope.gain.setValueAtTime(gain * 0.8, start + length * 0.45);
      envelope.gain.linearRampToValueAtTime(0, start + length);
      source.connect(envelope);
      if (context.createStereoPanner) {
        voice.panner = context.createStereoPanner();
        voice.panner.pan.value = (Math.random() - 0.5) * 0.5;
        envelope.connect(voice.panner).connect(this._limiter);
      } else envelope.connect(this._limiter);
      stopAt = start + length;
    }
    source.onended = () => this._removeVoice(voice);
    this._voices.add(voice);
    source.start(start, offset);
    if (stopAt !== null) source.stop(stopAt);
  }

  _removeVoice(voice) {
    voice.source.onended = null;
    try { voice.source.stop(); } catch { /* Already stopped. */ }
    voice.source.disconnect(); voice.envelope.disconnect(); voice.panner?.disconnect();
    this._voices.delete(voice);
  }

  /** Terminal cleanup; create another ArenaCrowd to use audio again. */
  async dispose() {
    if (this._disposed) return;
    this._disposed = true;
    const stopped = this.stop();
    globalThis.document?.removeEventListener('visibilitychange', this._onHidden);
    globalThis.window?.removeEventListener('pagehide', this._onPageHide);
    await stopped;
    for (const node of this._graph ?? []) node.disconnect();
    if (this._context && this._context.state !== 'closed') {
      try { await this._context.close(); } catch (error) { this.lastError = error; }
    }
    this._buffers = null;
  }
}

function arenaCrowdClamp(value, fallback) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
}

function arenaCrowdRamp(param, value, now, seconds) {
  if (param.cancelAndHoldAtTime) param.cancelAndHoldAtTime(now);
  else { const current = param.value; param.cancelScheduledValues(now); param.setValueAtTime(current, now); }
  param.setTargetAtTime(value, now, seconds);
}

function arenaCrowdClutch(event, elapsed) {
  const period = event.period;
  if (!Number.isInteger(period) || period < 4 || !Array.isArray(event.score) ||
      !event.score.slice(0, 2).every(Number.isFinite) || event.score.length < 2) return 0;
  const periodEnd = period === 4 ? 2880 : 2880 + (period - 4) * 300;
  const remaining = periodEnd - elapsed;
  if (remaining < 0 || remaining > 120 || Math.abs(event.score[0] - event.score[1]) > 6) return 0;
  return 0.55 + 0.45 * (1 - remaining / 120);
}
