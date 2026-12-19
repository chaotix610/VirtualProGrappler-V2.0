/**
 * Stage 2B wrestler lighting outside the match arena: the roster preview's
 * cool rim light and balanced fill (matchArenaScene.test.ts covers the arena).
 */
import { DirectionalLight, HemisphericLight, NullEngine } from "@babylonjs/core";
import { expect, it } from "vitest";
import { createRosterPreviewScene } from "@/ui/combat/rosterPreviewScene";

it("lights the roster preview with a balanced fill, the key and a cool rim toward the +Z camera", () => {
  const engine = new NullEngine();
  try {
    const scene = createRosterPreviewScene(engine);
    expect(scene.lights.map(light => light.name)).toEqual(["roster-preview-fill", "roster-preview-key", "roster-preview-rim"]);
    const [fill, key, rim] = scene.lights;
    expect(fill).toBeInstanceOf(HemisphericLight);
    expect(fill.intensity).toBe(0.58);
    expect((fill as HemisphericLight).groundColor.asArray()).toEqual([0.22, 0.22, 0.25]);
    expect(key).toBeInstanceOf(DirectionalLight);
    expect(key.intensity).toBe(1.4);
    expect(rim).toBeInstanceOf(DirectionalLight);
    expect(rim.intensity).toBe(0.52);
    expect((rim as DirectionalLight).direction.asArray()).toEqual([0.35, -0.45, 0.82]);
    expect(rim.diffuse.asArray()).toEqual([0.88, 0.93, 1]);
    // The camera sits on +Z; the rim travels toward it from behind the wrestler.
    expect(scene.activeCamera?.position.z).toBeGreaterThan(0);
    expect((rim as DirectionalLight).direction.z).toBeGreaterThan(0);
    scene.dispose();
  } finally {
    engine.dispose();
  }
});
