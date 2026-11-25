// Calibration only: how far a radius-based hand test reaches compared with mesh hand contact.
// Writes ../hand_reach_results.json. Run with hand-reach.vitest.config.mjs (see that file).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { numericHitRadii } from "@/data/combat/hitRadii";
import { jointStrikeConnects } from "@/game/combat/strikeGeometry";
// @ts-expect-error plain ESM analysis helper (mirrors src/data/combat/clips.ts numericClip)
import { load } from "./glb.mjs";

const scripts = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(scripts, "../../../..");
const HANDS = [9, 10, 17, 18]; // left hand/fingers, right hand/fingers (catalog index + 1)

test("radius-based hand reach versus mesh contact", () => {
  const buf = fs.readFileSync(path.join(repo, "assets/characters/models/steve_austin.glb"));
  const radii = numericHitRadii(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
  const stand: number[][] = load(11737).frames[0];
  const vec = (p: number[]) => ({ x: p[0], y: p[1], z: p[2] });
  const hd = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[2] - b[2]);
  const variants: Record<string, (g: number[][], t: number[][]) => boolean> = {
    "strike hit test (MOVE-SYSTEM 10.1) on hand joints vs head/pelvis":
      (g, t) => jointStrikeConnects(HANDS, g.map(vec), radii, t.map(vec), radii),
    "0.8 x (r_hand + r_target), head/pelvis":
      (g, t) => HANDS.some(j => [1, 5].some(k => hd(g[j - 1], t[k - 1]) <= 0.8 * (radii[j - 1] + radii[k - 1]))),
    "head only, r_hand + r_head": (g, t) => HANDS.some(j => hd(g[j - 1], t[4]) <= radii[j - 1] + radii[4]),
    "upper body/neck/head, r_hand + r_bone":
      (g, t) => HANDS.some(j => [3, 4, 5].some(k => hd(g[j - 1], t[k - 1]) <= radii[j - 1] + radii[k - 1])),
  };
  const result: Record<string, Record<string, [number, number] | null>> = {};
  for (const [name, connects] of Object.entries(variants)) {
    result[name] = {};
    for (const [file, frames] of [[11892, [13, 14]], [11893, [20, 21]]] as const) {
      const clip = load(file);
      for (const f of frames) {
        const grabber: number[][] = clip.frames[f], pz = grabber[0][2];
        const hits: number[] = [];
        for (let ahead = 30; ahead <= 160; ahead++) {
          const target = stand.map(p => [-p[0], p[1], pz + ahead - p[2]]); // standing target facing the grabber
          if (connects(grabber, target)) hits.push(ahead);
        }
        result[name][`${file}@${f}`] = hits.length ? [hits[0], hits[hits.length - 1]] : null;
      }
    }
  }
  const out = { units: "target pelvis distance ahead of the grabber pelvis at the window frame, cm (search 30-160)",
    model_radii_cm: { hand: radii[8], fingers: radii[9], upper_body: radii[2], neck: radii[3], head: radii[4], pelvis: radii[0] },
    variants: result };
  fs.writeFileSync(path.resolve(scripts, "../hand_reach_results.json"), JSON.stringify(out, null, 1) + "\n");
  console.log(JSON.stringify(out, null, 1));
  expect(Object.keys(result)).toHaveLength(4);
});
