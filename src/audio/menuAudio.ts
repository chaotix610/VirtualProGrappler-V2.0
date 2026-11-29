/**
 * Browser audio module. Teaching focus: how saved audio preferences and layered menu cues are managed at the presentation boundary.
 * File: src/audio/menuAudio.ts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
/**
 * Menu sound effects.
 *
 * Sound effects and synchronized, layered menu music share one audio context
 * and the saved master volume.
 *
 * Every entry point is safe to call anywhere: with no AudioContext - the unit
 * suite, or a browser that blocks audio - the whole module quietly does
 * nothing. A menu must never break because a sound could not play.
 */

import type { DirectorCue } from "@/game/combat/director/types";

/** The cues the screens ask for, by what the player just did. */
export type MenuCue =
  /** Cursor moved to another row. */
  | "move"
  /** A row was taken: a page opened, an arena loaded, a rebind started. */
  | "select"
  /** Backing out of a screen, a page, or a modal. */
  | "back"
  /** A panel or overlay toggled without leaving the screen. */
  | "toggle"
  /** Something finished: a save landed, a binding was written. */
  | "confirm"
  /** The input was refused: an unbuilt route, a failed save or load. */
  | "deny";

/** One oscillator within a cue. */
export interface Tone {
  /** Offset from the start of the cue, in seconds. */
  at: number;
  /** Starting frequency, in hertz. */
  freq: number;
  /** Frequency glided to over the tone's life, when it is not steady. */
  to?: number;
  /** Length in seconds. */
  dur: number;
  type: OscillatorType;
  /** Peak of this tone's envelope, before the master volume. */
  gain: number;
}

/**
 * The cue table.
 *
 * Kept declarative so the sound of a screen is a data change here rather than
 * an edit inside the playback code, and so the set stays small enough to hear
 * as a family: square waves, short, no cue longer than a fifth of a second.
 */
export const MENU_CUES: Record<MenuCue, Tone[]> = {
  // Dry and quiet: this one fires on every row, including key repeat.
  move: [{ at: 0, freq: 520, to: 560, dur: 0.05, type: "square", gain: 0.16 }],

  // Rising pair, the classic "accepted" shape.
  select: [
    { at: 0, freq: 660, to: 880, dur: 0.06, type: "square", gain: 0.18 },
    { at: 0.055, freq: 1100, dur: 0.09, type: "square", gain: 0.15 },
  ],

  // The inverse of select, so backing out is audibly the opposite of entering.
  back: [{ at: 0, freq: 440, to: 260, dur: 0.11, type: "square", gain: 0.16 }],

  // A click rather than a note: overlays open and close often.
  toggle: [{ at: 0, freq: 880, dur: 0.035, type: "triangle", gain: 0.14 }],

  // Three notes up. Reserved for work that completed, not for navigation.
  confirm: [
    { at: 0, freq: 660, dur: 0.07, type: "square", gain: 0.15 },
    { at: 0.06, freq: 880, dur: 0.07, type: "square", gain: 0.15 },
    { at: 0.12, freq: 1320, dur: 0.12, type: "square", gain: 0.14 },
  ],

  // Low and buzzing, so a refusal is unmistakable next to the blips above.
  deny: [{ at: 0, freq: 200, to: 120, dur: 0.18, type: "sawtooth", gain: 0.16 }],
};

/** Where the mute and volume settings persist. */
export const AUDIO_STORAGE_KEY = "vpg-audio";

/** Held back-to-back cues apart, in seconds. */
const RETRIGGER_FLOOR = 0.035;

/** Ramp to peak. Long enough to avoid a click, short enough to stay punchy. */
const ATTACK = 0.008;

/**
 * Exponential ramps cannot reach zero, so the envelopes decay to this instead.
 * Inaudible, and the oscillator stops immediately afterwards.
 */
const SILENCE = 0.0001;

export interface AudioSettings {
  muted: boolean;
  /** Master level, 0 to 1. */
  volume: number;
}

const settings: AudioSettings = { muted: false, volume: 0.5 };
let persist: ((settings: AudioSettings) => void) | null = null;

export function exportAudioSettings(): AudioSettings {
  return { ...settings };
}

export function applyAudioSettings(value: AudioSettings): void {
  settings.muted = value.muted;
  settings.volume = value.volume;
  applyVolume();
}

export function setAudioPersistence(callback: ((settings: AudioSettings) => void) | null): void {
  persist = callback;
}

let context: AudioContext | null = null;
let master: GainNode | null = null;
/** When each cue last started, so repeats do not stack into a buzz. */
const lastPlayed = new Map<MenuCue, number>();

export function menuAudioMuted(): boolean {
  return settings.muted;
}

export function menuAudioVolume(): number {
  return settings.volume;
}

export function setMenuAudioMuted(muted: boolean): void {
  settings.muted = muted;
  applyVolume();
  save();
}

/** Sets the master level. Values outside 0..1 are clamped rather than refused. */
export function setMenuAudioVolume(volume: number): void {
  if (!Number.isFinite(volume)) return;
  settings.volume = Math.min(1, Math.max(0, volume));
  applyVolume();
  save();
}

/**
 * Plays a cue.
 *
 * Fire and forget: no promise, no error. Called from key handlers and click
 * handlers, which have their own work to get on with.
 */
export function playMenuCue(cue: MenuCue): void {
  if (settings.muted || activeLease?.kind === "match") return;

  const ctx = audio();
  if (!ctx || !master) return;

  const now = ctx.currentTime;
  const last = lastPlayed.get(cue) ?? -Infinity;
  if (now - last < RETRIGGER_FLOOR) return;
  lastPlayed.set(cue, now);

  try {
    for (const tone of MENU_CUES[cue]) schedule(ctx, master, tone, now + tone.at);
  } catch {
    // A context that died mid-cue is not worth taking the menu down for.
  }
}

/**
 * Loads the saved mute and volume.
 *
 * Called once at startup, like `loadSavedBindings`. Unknown or malformed
 * values are ignored rather than trusted: this is user-editable storage.
 */
export function loadSavedAudioSettings(): void {
  const store = storage();
  if (!store) return;

  let saved: unknown;
  try {
    const raw = store.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return;
    saved = JSON.parse(raw);
  } catch {
    return;
  }

  const record = saved as Partial<AudioSettings> | null;
  if (typeof record?.muted === "boolean") settings.muted = record.muted;
  if (typeof record?.volume === "number" && Number.isFinite(record.volume)) {
    settings.volume = Math.min(1, Math.max(0, record.volume));
  }
  applyVolume();
}

/** Schedules one tone's oscillator and envelope, then forgets about it. */
function schedule(
  ctx: AudioContext,
  destination: GainNode,
  tone: Tone,
  start: number,
  active?: Set<() => void>,
): void {
  const osc = ctx.createOscillator();
  const envelope = ctx.createGain();

  osc.type = tone.type;
  osc.frequency.setValueAtTime(tone.freq, start);
  if (tone.to !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(tone.to, start + tone.dur);
  }

  envelope.gain.setValueAtTime(SILENCE, start);
  envelope.gain.linearRampToValueAtTime(tone.gain, start + ATTACK);
  envelope.gain.exponentialRampToValueAtTime(SILENCE, start + tone.dur);

  const disconnect = () => {
    active?.delete(cancel);
    osc.onended = null;
    osc.disconnect();
    envelope.disconnect();
  };
  const cancel = () => {
    try { osc.stop(); } catch { /* The oscillator may already be finished. */ }
    disconnect();
  };
  active?.add(cancel);
  osc.onended = disconnect;
  try {
    osc.connect(envelope);
    envelope.connect(destination);
    osc.start(start);
    osc.stop(start + tone.dur + 0.02);
  } catch (error) {
    cancel();
    throw error;
  }
}

/**
 * The shared context, built on the first cue.
 *
 * Built lazily because a context created before the player has touched the
 * page starts suspended under autoplay policy. The first cue always follows a
 * key press or a click, so by then it is allowed to run - and a context that
 * was suspended anyway (the tab was hidden) is resumed here.
 */
function audio(resume = true): AudioContext | null {
  if (context) {
    if (resume && context.state === "suspended") void context.resume().catch(() => {});
    return context;
  }

  const Ctor = contextConstructor();
  if (!Ctor) return null;

  try {
    context = new Ctor();
    master = context.createGain();
    master.connect(context.destination);
    applyVolume();
  } catch {
    // Audio is unavailable for this page. Stop asking.
    context = null;
    master = null;
  }

  return context;
}

function contextConstructor(): typeof AudioContext | null {
  if (typeof window === "undefined") return null;
  const scope = window as typeof window & { webkitAudioContext?: typeof AudioContext };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function applyVolume(): void {
  if (!master || !context) return;
  const level = settings.muted ? 0 : settings.volume;
  // Ramped rather than set, so muting mid-cue does not click.
  master.gain.setTargetAtTime(level, context.currentTime, 0.01);
}

function storage(): Storage | null {
  // Absent under the unit suite, and can throw when cookies are blocked.
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function save(): void {
  if (persist) return persist(exportAudioSettings());
  const store = storage();
  if (!store) return;
  try {
    store.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // A full or blocked quota should not break the menus.
  }
}

/** All stems run together; navigation changes gains, never playback position. */
const MUSIC_URLS = [
  new URL("../../assets/ui/audio/music/menu-music-basetrack.mp3", import.meta.url).href,
  new URL("../../assets/ui/audio/music/menu-music-overlay-1.mp3", import.meta.url).href,
  new URL("../../assets/ui/audio/music/menu-music-overlay-2.mp3", import.meta.url).href,
];

export type MatchImpactCue = "hit" | "block" | "wrench";
const impacts: Record<MatchImpactCue, readonly Tone[]> = {
  hit: [
    { at: 0, freq: 135, to: 46, dur: 0.11, type: "triangle", gain: 0.32 },
    { at: 0, freq: 290, to: 75, dur: 0.055, type: "sawtooth", gain: 0.065 },
  ],
  block: [{ at: 0, freq: 290, to: 105, dur: 0.06, type: "square", gain: 0.095 }],
  wrench: [{ at: 0, freq: 110, to: 54, dur: 0.13, type: "triangle", gain: 0.25 }],
};

const BELL_TONES: readonly Tone[] = [
  { at: 0, freq: 880, dur: 0.26, type: "triangle", gain: 0.26 },
  { at: 0, freq: 1320, dur: 0.22, type: "sine", gain: 0.16 },
  { at: 0.14, freq: 880, dur: 0.24, type: "triangle", gain: 0.22 },
];

const PIN_COUNT_TONES: Readonly<Record<1 | 2 | 3, readonly Tone[]>> = {
  1: [{ at: 0, freq: 330, to: 220, dur: 0.09, type: "triangle", gain: 0.26 }],
  2: [{ at: 0, freq: 392, to: 260, dur: 0.1, type: "triangle", gain: 0.28 }],
  3: [
    { at: 0, freq: 494, to: 330, dur: 0.12, type: "triangle", gain: 0.3 },
    { at: 0.05, freq: 659, dur: 0.14, type: "sine", gain: 0.18 },
  ],
};

const DECISIVE_RESULT_TONES: readonly Tone[] = [
  { at: 0, freq: 880, dur: 0.2, type: "triangle", gain: 0.24 },
  { at: 0.15, freq: 880, dur: 0.2, type: "triangle", gain: 0.24 },
  { at: 0.3, freq: 880, dur: 0.28, type: "triangle", gain: 0.26 },
  { at: 0.3, freq: 1320, dur: 0.24, type: "sine", gain: 0.16 },
];

const DRAW_RESULT_TONES: readonly Tone[] = [
  { at: 0, freq: 660, dur: 0.2, type: "triangle", gain: 0.22 },
  { at: 0.18, freq: 587, dur: 0.26, type: "triangle", gain: 0.22 },
];

/** MATCH-DIRECTOR-SPEC §6: map each typed official cue to non-blocking SFX tones. */
export function directorCueTones(cue: DirectorCue): readonly Tone[] {
  switch (cue.kind) {
    case "bell":
      return BELL_TONES;
    case "pin_count":
      return PIN_COUNT_TONES[cue.count];
    case "outside_count": {
      const high = cue.count >= 8;
      return [{ at: 0, freq: high ? 620 : 520, to: high ? 580 : 480, dur: 0.08, type: "square", gain: 0.14 }];
    }
    case "result":
      return cue.result.winner === null ? DRAW_RESULT_TONES : DECISIVE_RESULT_TONES;
  }
}

export interface AudioLeaseOptions {
  readonly sfx?: boolean;
  readonly bgm?: boolean;
  readonly musicDepth?: number;
}

export interface AudioLease {
  start(): Promise<void>;
  /** Call from the owning screen's keyboard/pointer gesture handlers. */
  retry(): Promise<void>;
  setMusicDepth(depth: number): void;
  setSfxEnabled(enabled: boolean): void;
  setBgmEnabled(enabled: boolean): void;
  playMenuCue(cue: MenuCue): void;
  playImpact(cue: MatchImpactCue): void;
  playDirectorCue?(cue: DirectorCue): void;
  clearImpacts(): void;
  clearMatchCues?(): void;
  release(): void;
}

let activeLease: ScreenAudio | undefined;
let legacyMenu: ScreenAudio | undefined;
const musicBuffers = new Map<string, Promise<AudioBuffer>>();

/** Replaces the current owner synchronously. The returned lease is its token. */
export function acquireAudioLease(kind: "menu" | "match", options: AudioLeaseOptions = {}): AudioLease {
  return claimAudio(kind, options);
}

function claimAudio(kind: "menu" | "match", options: AudioLeaseOptions): ScreenAudio {
  activeLease?.release();
  const lease = new ScreenAudio(kind, options);
  activeLease = lease;
  void lease.start();
  return lease;
}

/** Root = 1, first submenu = 2, second submenu and deeper = 3. */
export function setMenuMusicDepth(depth: number): void {
  if (activeLease && activeLease !== legacyMenu) return;
  if (!activeLease && depth > 0) legacyMenu = claimAudio("menu", { musicDepth: depth });
  else legacyMenu?.setMusicDepth(depth);
}

/** Called on user gestures too, to unlock browsers that suspend autoplay. */
export async function startMenuMusic(): Promise<void> {
  await legacyMenu?.retry();
}

export function stopMenuMusic(): void {
  legacyMenu?.release();
  legacyMenu = undefined;
}

function loadMusicBuffer(ctx: AudioContext, url: string): Promise<AudioBuffer> {
  let pending = musicBuffers.get(url);
  if (!pending) {
    pending = (async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Music load failed: ${response.status}`);
      return ctx.decodeAudioData(await response.arrayBuffer());
    })();
    musicBuffers.set(url, pending);
    void pending.catch(() => {
      if (musicBuffers.get(url) === pending) musicBuffers.delete(url);
    });
  }
  return pending;
}

class ScreenAudio implements AudioLease {
  private sfx: boolean;
  private bgm: boolean;
  private musicDepth: number;
  private sfxGain?: GainNode;
  private bgmGain?: GainNode;
  private pending?: Promise<void>;
  private readonly stems: { source: AudioBufferSourceNode; gain?: GainNode }[] = [];
  private readonly cueTails = new Set<() => void>();
  private readonly impactTails = new Set<() => void>();
  private readonly directorTails = new Set<() => void>();
  private readonly lastCue = new Map<MenuCue, number>();

  constructor(readonly kind: "menu" | "match", options: AudioLeaseOptions) {
    this.sfx = options.sfx ?? true;
    this.bgm = options.bgm ?? true;
    this.musicDepth = Math.max(0, Math.floor(options.musicDepth ?? 1));
  }

  async start(): Promise<void> {
    if (!this.wantsLoop) return;
    if (this.pending) return this.pending;
    const ctx = audio(false);
    if (!ctx || ctx.state !== "running" || !master || this.stems.length) return;
    this.pending = this.startMusic(ctx).catch(() => this.stopSources());
    try {
      await this.pending;
    } finally {
      this.pending = undefined;
    }
  }

  async retry(): Promise<void> {
    if (!this.ownsAudio) return;
    try {
      const ctx = audio(false);
      if (ctx?.state === "suspended") await ctx.resume();
      if (this.ownsAudio) await this.start();
    } catch {
      // A later gesture can retry the owning screen's audio.
    }
  }

  setMusicDepth(depth: number): void {
    if (!this.ownsAudio || this.kind !== "menu") return;
    this.musicDepth = Math.max(0, Math.floor(depth));
    this.updateGains();
    if (this.musicDepth > 0) void this.retry();
  }

  setSfxEnabled(enabled: boolean): void {
    if (!this.ownsAudio) return;
    this.sfx = enabled;
    if (!enabled) {
      this.clearImpacts();
      for (const cancel of this.cueTails) cancel();
    }
    this.updateGains();
  }

  setBgmEnabled(enabled: boolean): void {
    if (!this.ownsAudio) return;
    this.bgm = enabled;
    this.updateGains();
    if (enabled) void this.start();
  }

  playMenuCue(cue: MenuCue): void {
    if (!this.canPlayCue) return;
    const now = context!.currentTime;
    if (now - (this.lastCue.get(cue) ?? -Infinity) < RETRIGGER_FLOOR) return;
    this.lastCue.set(cue, now);
    this.playTones(MENU_CUES[cue], this.cueTails);
  }

  playImpact(cue: MatchImpactCue): void {
    if (this.kind === "match" && this.canPlayCue) this.playTones(impacts[cue], this.impactTails);
  }

  playDirectorCue(cue: DirectorCue): void {
    if (this.kind === "match" && this.canPlayCue) this.playTones(directorCueTones(cue), this.directorTails);
  }

  clearImpacts(): void {
    for (const cancel of this.impactTails) cancel();
    for (const cancel of this.directorTails) cancel();
  }

  clearMatchCues(): void {
    this.clearImpacts();
  }

  release(): void {
    if (!this.ownsAudio) return;
    activeLease = undefined;
    this.stopSources();
    this.clearImpacts();
    for (const cancel of this.cueTails) cancel();
    this.sfxGain?.disconnect();
    this.bgmGain?.disconnect();
  }

  private get ownsAudio(): boolean { return activeLease === this; }
  private get wantsLoop(): boolean { return this.ownsAudio && (this.kind === "match" || this.musicDepth > 0); }
  private get canPlayCue(): boolean {
    return this.ownsAudio && this.sfx && !settings.muted && settings.volume > 0 && context?.state === "running";
  }

  private playTones(tones: readonly Tone[], tails: Set<() => void>): void {
    try {
      const ctx = context!;
      const destination = this.sfxGain ??= this.channel(ctx, this.sfx);
      const now = ctx.currentTime;
      for (const tone of tones) schedule(ctx, destination, tone, now + tone.at, tails);
    } catch {
      // Audio failures leave the owning screen usable.
    }
  }

  private async startMusic(ctx: AudioContext): Promise<void> {
    const urls = this.kind === "menu" ? MUSIC_URLS : MUSIC_URLS.slice(0, 1);
    const buffers = await Promise.all(urls.map(url => loadMusicBuffer(ctx, url)));
    if (!this.wantsLoop || ctx.state !== "running") return;
    const destination = this.bgmGain ??= this.channel(ctx, this.bgm);
    // One loop boundary keeps the three menu stems in phase.
    const loopEnd = Math.min(...buffers.map(buffer => buffer.duration));
    const start = ctx.currentTime + 0.05;
    buffers.forEach((buffer, index) => {
      const source = ctx.createBufferSource();
      const gain = this.kind === "menu" ? ctx.createGain() : undefined;
      this.stems.push({ source, gain });
      source.buffer = buffer;
      source.loop = true;
      source.loopEnd = loopEnd;
      if (gain) {
        gain.gain.setValueAtTime(index < this.musicDepth ? 1 : 0, start);
        gain.connect(destination);
      }
      source.connect(gain ?? destination);
      source.start(start);
    });
  }

  private channel(ctx: AudioContext, enabled: boolean): GainNode {
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(Number(enabled), ctx.currentTime);
    gain.connect(master!);
    return gain;
  }

  private updateGains(): void {
    if (!context) return;
    const now = context.currentTime;
    this.sfxGain?.gain.setTargetAtTime(Number(this.sfx), now, 0.01);
    this.bgmGain?.gain.setTargetAtTime(Number(this.bgm), now, 0.01);
    this.stems.forEach(({ gain }, index) => {
      gain?.gain.setTargetAtTime(Number(index < this.musicDepth), now, 0.025);
    });
  }

  private stopSources(): void {
    for (const { source, gain } of this.stems.splice(0)) {
      try { source.stop(); } catch { /* Startup may have failed before calling start. */ }
      source.disconnect();
      gain?.disconnect();
    }
  }
}
