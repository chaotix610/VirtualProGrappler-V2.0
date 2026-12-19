// Before/after WebGL harness for the Stage 2B shading polish (run_babylon_before_after.sh). Served from each
// code tree; it drives that tree's own CharacterStage, roster preview scene and
// MatchArenaScene, so lighting and materials come from the real classes.
import { Engine } from "@babylonjs/core";
import { CharacterLookBook } from "@/data/characters/characterLook";
import { loadBundledCreatorWrestler, loadCreatorManifest } from "@/data/characters/creatorAssets";
import { clipDefinition, clipLoader } from "@/data/combat/animations";
import { resolveMatchDevFixture } from "@/data/combat/matchDevFixture";
import { AnimationPlayer } from "@/game/combat/animation";
import { Wrestler } from "@/game/combat/Wrestler";
import { CombatCharacterRig, loadCharacterContainer } from "@/renderer/CombatCharacterRig";
import { MatchArenaScene } from "@/renderer/MatchArenaScene";
import { CharacterStage } from "@/renderer/character/CharacterStage";
import { compileModularCharacterGlb } from "@/renderer/character/CharacterComposer";
import { createRosterPreviewScene } from "@/ui/combat/rosterPreviewScene";

declare global { interface Window { harness: { ready: boolean; error: string | null } } }
window.harness = { ready: false, error: null };
const params = new URLSearchParams(location.search);
const view = params.get("view") ?? "creator";
const ids = (params.get("ids") ?? "the-rock").split(",");
const width = Number(params.get("w") ?? 480);
const height = Number(params.get("h") ?? 640);
const canvas = document.getElementById("view") as HTMLCanvasElement;
canvas.style.width = `${width}px`;
canvas.style.height = `${height}px`;
canvas.width = width;
canvas.height = height;
const STANCE = 11737;
const frames = (count: number) => new Promise<void>(resolve => {
  const step = () => (count-- <= 0 ? resolve() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});

async function recipe(id: string) {
  const manifest = await loadCreatorManifest();
  const wrestler = await loadBundledCreatorWrestler(id);
  return { manifest, recipe: new CharacterLookBook(manifest).recipe(wrestler.look.costumes[0]) };
}

async function stancePose(index = 0, setup = { position: { x: 0, y: 0, z: 0 }, yaw: 0, speed: 2 as const, movementStyle: 0 as const }) {
  const clip = await clipLoader()(STANCE);
  const wrestler = new Wrestler(index, { body: setup });
  wrestler.body!.animation = new AnimationPlayer(clip, true, true);
  wrestler.body!.commitPose(true);
  return wrestler;
}

async function creator() {
  const { manifest, recipe: look } = await recipe(ids[0]);
  const stage = new CharacterStage(canvas, manifest);
  await stage.build(look);
  await stage.setAnimation(clipDefinition(STANCE).file);
  stage.seek(0);
  stage.view((params.get("pose") ?? "front") as "front", { immediate: true });
  await frames(30);
}

async function roster() {
  const { manifest, recipe: look } = await recipe(ids[0]);
  const engine = new Engine(canvas, true, { preserveDrawingBuffer: true, stencil: false }, true);
  const scene = createRosterPreviewScene(engine);
  const bytes = await compileModularCharacterGlb(manifest, look, { name: ids[0] });
  const container = await loadCharacterContainer(scene, new Uint8Array(bytes));
  // Same sequence as MatchRosterPreview.vue's show().
  const rig = CombatCharacterRig.instantiate(container, 0);
  rig.setBlendTicks(0);
  const wrestler = await stancePose();
  if (!rig.applyPose(wrestler.body!, 1)) throw new Error("stance pose missing");
  await scene.whenReadyAsync();
  rig.setVisible(true);
  engine.runRenderLoop(() => scene.render());
  await frames(30);
}

async function match() {
  const manifest = await loadCreatorManifest();
  const fixture = resolveMatchDevFixture();
  const bytes = new Map<string, Promise<ArrayBuffer>>();
  const participants = fixture.participants.map((row, index) => {
    const id = ids[index] ?? ids[0];
    bytes.set(`caw/${id}`, recipe(id).then(({ recipe: look }) => compileModularCharacterGlb(manifest, look, { name: id })));
    return { ...row, modelPath: `caw/${id}` };
  });
  const arena = new MatchArenaScene(canvas, { ...fixture, participants }, {
    strictSkins: true, modelBytes: path => bytes.get(path)!,
  });
  await arena.load();
  const wrestlers = await Promise.all(participants.map(({ index, setup }) => stancePose(index, setup as never)));
  wrestlers[0].body!.focus = wrestlers[1];
  wrestlers[1].body!.focus = wrestlers[0];
  arena.setCameraPreset((params.get("camera") ?? "default") as "default");
  const loop = () => { arena.render(wrestlers, 1); requestAnimationFrame(loop); };
  loop();
  await frames(30);
}

({ creator, roster, match }[view] ?? creator)().then(
  () => { window.harness.ready = true; },
  error => { window.harness.error = error instanceof Error ? `${error.message}\n${error.stack}` : String(error); },
);
