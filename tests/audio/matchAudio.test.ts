import { beforeEach, expect, it, vi } from "vitest";

class Gain {
  readonly connects: unknown[] = [];
  readonly disconnect = vi.fn();
  readonly gain = new Parameter();
  connect(destination: unknown) { this.connects.push(destination); }
}

class Parameter {
  value = 1;
  setValueAtTime(value: number) { this.value = value; }
  setTargetAtTime(value: number) { this.value = value; }
  linearRampToValueAtTime(value: number) { this.value = value; }
  exponentialRampToValueAtTime(value: number) { this.value = value; }
}

class Source {
  readonly frequency = new Parameter();
  readonly connect = vi.fn<(destination: Gain) => void>();
  readonly start = vi.fn();
  readonly stop = vi.fn();
  readonly disconnect = vi.fn();
  buffer?: unknown;
  loop = false;
  loopEnd = 0;
  onended: (() => void) | null = null;
}

let context: FakeAudio;
let initialState: AudioContextState;
let allowResume: boolean;
let decode: () => Promise<{ duration: number }>;
let audio: typeof import("@/audio/menuAudio");
const fetchMusic = vi.fn(async () => new Response(new Uint8Array([2, 3])));

class FakeAudio {
  readonly destination = {};
  readonly currentTime = 10;
  readonly gains: Gain[] = [];
  readonly loops: Source[] = [];
  readonly tones: Source[] = [];
  state = initialState;
  readonly resume = vi.fn(async () => {
    if (!allowResume) throw new Error("Gesture needed");
    this.state = "running";
  });
  readonly decodeAudioData = vi.fn(() => decode());

  constructor() { context = this; }
  createGain() { const node = new Gain(); this.gains.push(node); return node; }
  createBufferSource() { const node = new Source(); this.loops.push(node); return node; }
  createOscillator() { const node = new Source(); this.tones.push(node); return node; }
}

beforeEach(async () => {
  vi.resetModules();
  fetchMusic.mockClear();
  initialState = "running";
  allowResume = true;
  decode = async () => ({ duration: 12 });
  vi.stubGlobal("window", { AudioContext: FakeAudio });
  vi.stubGlobal("fetch", fetchMusic);
  audio = await import("@/audio/menuAudio");
});

it.each([
  [true, true], [true, false], [false, true], [false, false],
])("keeps the match SFX and BGM channels independent with SFX=%s BGM=%s", async (sfx, bgm) => {
  const lease = audio.acquireAudioLease("match", { sfx, bgm });
  await lease.start();
  expect(context.loops).toHaveLength(1);
  expect(fetchMusic).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("menu-music-basetrack.mp3"));
  const [loop] = context.loops;
  const [master] = context.gains;
  const bgmGain = loop.connect.mock.calls[0][0];
  expect(bgmGain.connects).toEqual([master]);
  expect(bgmGain.gain.value).toBe(Number(bgm));
  expect(loop.loop).toBe(true);
  expect(loop.loopEnd).toBe(12);
  lease.playImpact("block");
  lease.playImpact("block");
  lease.playMenuCue("move");
  expect(context.tones).toHaveLength(sfx ? 3 : 0);
  if (sfx) {
    const envelope = context.tones[0].connect.mock.calls[0][0];
    const sfxGain = envelope.connects[0] as Gain;
    expect(sfxGain).not.toBe(bgmGain);
    expect(sfxGain.connects).toEqual([master]);
    lease.clearImpacts();
    expect(context.tones[0].disconnect).toHaveBeenCalledOnce();
    expect(context.tones[2].disconnect).not.toHaveBeenCalled();
  }
  lease.setBgmEnabled(!bgm);
  lease.setBgmEnabled(bgm);
  await lease.retry();
  expect(loop.start).toHaveBeenCalledTimes(1);
  expect(context.loops).toHaveLength(1);
  lease.release();
  expect(loop.stop).toHaveBeenCalledOnce();
  expect(bgmGain.disconnect).toHaveBeenCalledOnce();
  expect(context.tones.every(tone => tone.disconnect.mock.calls.length === 1)).toBe(true);
});

it("applies the saved master settings without persisting session toggles", async () => {
  const persist = vi.fn();
  audio.setAudioPersistence(persist);
  audio.applyAudioSettings({ muted: false, volume: 0.34 });
  const lease = audio.acquireAudioLease("match");
  await lease.start();
  expect(context.gains[0].gain.value).toBe(0.34);
  lease.setSfxEnabled(false);
  lease.setSfxEnabled(true);
  lease.setBgmEnabled(false);
  expect(persist).not.toHaveBeenCalled();
  audio.setMenuAudioMuted(true);
  expect(context.gains[0].gain.value).toBe(0);
  lease.playImpact("hit");
  expect(context.tones).toHaveLength(0);
  audio.setMenuAudioVolume(0.6);
  audio.setMenuAudioMuted(false);
  expect(context.gains[0].gain.value).toBe(0.6);
  expect(persist).toHaveBeenLastCalledWith({ muted: false, volume: 0.6 });
  lease.playImpact("hit");
  expect(context.tones).toHaveLength(2);
  lease.release();
});

it("retries suspended audio on a gesture and drops any earlier one-shot cues", async () => {
  initialState = "suspended";
  allowResume = false;
  const lease = audio.acquireAudioLease("match");
  lease.playImpact("hit");
  await lease.retry();
  expect(context.resume).toHaveBeenCalledTimes(1);
  expect(context.loops).toHaveLength(0);
  expect(fetchMusic).not.toHaveBeenCalled();
  allowResume = true;
  await Promise.all([lease.retry(), lease.retry()]);
  expect(context.state).toBe("running");
  expect(context.loops).toHaveLength(1);
  expect(context.tones).toHaveLength(0);
  lease.release();
});

it("cancels a stale match decode across handover and shares the base buffer with the menu", async () => {
  let finishDecode!: (buffer: { duration: number }) => void;
  const pending = new Promise<{ duration: number }>(resolve => { finishDecode = resolve; });
  decode = () => pending;
  const first = audio.acquireAudioLease("match");
  const oldStart = first.start();
  await vi.waitFor(() => expect(context.decodeAudioData).toHaveBeenCalledOnce());
  const menu = audio.acquireAudioLease("menu", { musicDepth: 2 });
  const menuStart = menu.start();
  finishDecode({ duration: 12 });
  await Promise.all([oldStart, menuStart]);
  expect(context.loops).toHaveLength(3);
  expect(context.loops.map(loop => loop.connect.mock.calls[0][0].gain.value)).toEqual([1, 1, 0]);
  expect(context.decodeAudioData).toHaveBeenCalledTimes(3);
  first.release();
  expect(context.loops.every(loop => loop.stop.mock.calls.length === 0)).toBe(true);

  const next = audio.acquireAudioLease("match");
  await next.start();
  expect(context.loops).toHaveLength(4);
  expect(context.loops.slice(0, 3).every(loop => loop.stop.mock.calls.length === 1)).toBe(true);
  expect(context.decodeAudioData).toHaveBeenCalledTimes(3);
  menu.release();
  expect(context.loops[3].stop).not.toHaveBeenCalled();
  next.release();
});

it("preserves legacy depth and makes a late legacy stop harmless to the match", async () => {
  audio.setMenuMusicDepth(1);
  await audio.startMenuMusic();
  expect(context.loops).toHaveLength(3);
  audio.setMenuMusicDepth(3);
  expect(context.loops.map(loop => loop.connect.mock.calls[0][0].gain.value)).toEqual([1, 1, 1]);
  const match = audio.acquireAudioLease("match");
  audio.stopMenuMusic();
  await match.start();
  expect(context.loops).toHaveLength(4);
  expect(context.loops[3].stop).not.toHaveBeenCalled();
  match.release();
});

it("can retry a failed decode without stacking loops", async () => {
  let available = false;
  decode = async () => {
    if (!available) throw new Error("decode failed");
    return { duration: 4 };
  };
  const match = audio.acquireAudioLease("match");
  await match.start();
  expect(context.loops).toHaveLength(0);
  available = true;
  await Promise.all([match.start(), match.retry()]);
  expect(context.loops).toHaveLength(1);
  match.release();
});

it("plays typed Director bell, pin_count, outside_count, and result cues under SFX/mute controls without affecting BGM or menu cues", async () => {
  const lease = audio.acquireAudioLease("match", { sfx: true, bgm: true });
  await lease.start();
  expect(context.loops).toHaveLength(1);

  // Bell, pin counts 1/2/3, outside counts, decisive result, and draw result each emit distinct tone sequences.
  lease.playDirectorCue?.({ kind: "bell", generation: 1, tick: 0 });
  const afterBell = context.tones.length;
  expect(afterBell).toBeGreaterThan(0);

  lease.playDirectorCue?.({ kind: "pin_count", generation: 1, tick: 30, count: 1, sequence: 1, actorIndex: 0, targetIndex: 1 });
  lease.playDirectorCue?.({ kind: "pin_count", generation: 1, tick: 60, count: 2, sequence: 1, actorIndex: 0, targetIndex: 1 });
  lease.playDirectorCue?.({ kind: "pin_count", generation: 1, tick: 90, count: 3, sequence: 1, actorIndex: 0, targetIndex: 1 });
  const afterPins = context.tones.length;
  expect(afterPins).toBeGreaterThan(afterBell);

  lease.playDirectorCue?.({ kind: "outside_count", generation: 1, tick: 120, count: 5, sequence: 1 });
  lease.playDirectorCue?.({ kind: "outside_count", generation: 1, tick: 300, count: 10, sequence: 1 });
  lease.playDirectorCue?.({
    kind: "result", generation: 1, tick: 300,
    result: { kind: "count_out", winner: 0, loser: 1, drawReason: null, tick: 300, elapsedActiveTicks: 301 },
  });
  lease.playDirectorCue?.({
    kind: "result", generation: 1, tick: 1800,
    result: { kind: "time_limit", winner: null, loser: null, drawReason: "time_limit", tick: 1800, elapsedActiveTicks: 1800 },
  });
  const afterOfficial = context.tones.length;
  expect(afterOfficial).toBeGreaterThan(afterPins);

  // Menu cue lives in its own bucket and survives clearMatchCues().
  lease.playMenuCue("select");
  const menuTone = context.tones[context.tones.length - 1];
  lease.clearMatchCues?.();
  expect(context.tones.slice(0, afterOfficial).every(tone => tone.disconnect.mock.calls.length === 1)).toBe(true);
  expect(menuTone.disconnect).not.toHaveBeenCalled();
  expect(context.loops[0].stop).not.toHaveBeenCalled();

  // SFX toggle off and master mute silence Director cues while leaving BGM loop intact.
  const beforeMuted = context.tones.length;
  lease.setSfxEnabled(false);
  lease.playDirectorCue?.({ kind: "bell", generation: 2, tick: 0 });
  expect(context.tones.length).toBe(beforeMuted);
  lease.setSfxEnabled(true);
  audio.setMenuAudioMuted(true);
  lease.playDirectorCue?.({ kind: "bell", generation: 2, tick: 1 });
  expect(context.tones.length).toBe(beforeMuted);
  audio.setMenuAudioMuted(false);
  lease.release();
});
