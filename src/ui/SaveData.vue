<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/SaveData.vue -->
<template>
  <div ref="root" class="save-data">
    <header><h1>Save Data</h1><button @click="back">Back</button></header>
    <p role="status">{{ modeLabel }} · {{ saves.status.pending ? 'Saving…' : saves.status.unsaved ? 'Changes waiting to save' : saves.status.mode === 'persistent' ? 'Saved in this browser' : 'Kept for this session' }}</p>
    <p v-if="saves.status.reason" class="warning">{{ saves.status.reason }}</p>
    <p v-if="saves.status.error" class="warning" role="alert">{{ saves.status.error }} <button :disabled="busy" @click="retry">Retry saving</button></p>
    <p v-if="notice" role="status">{{ notice }}</p>

    <section>
      <h2>Local saves</h2>
      <label>Selected save <select :value="active.id" :disabled="busy" @change="switchSave"><option v-for="save in workspace.saves" :key="save.id" :value="save.id">{{ save.name }}</option></select></label>
      <label>Save name <input v-model="saveName" maxlength="160" :disabled="busy" /></label>
      <div class="actions">
        <button :disabled="busy || !saveName.trim()" @click="rename">Rename</button>
        <button :disabled="busy || !saveName.trim() || workspace.saves.length >= LIMITS.saves" @click="create">Create New Save</button>
        <button :disabled="busy || workspace.saves.length < 2" @click="confirmDelete = true">Delete Selected Save…</button>
      </div>
      <p>Exhibition progress: {{ formatProgressSummary(active.progress) }}.</p>
      <div v-if="confirmDelete" class="confirmation" role="group" aria-label="Confirm save deletion">
        <p>Delete “{{ active.name }}” and its custom arenas, imported images, recovery draft, exhibition progress and unlockables? Images another save also uses stay with that save.</p>
        <button :disabled="busy" @click="deleteSave">Delete Save</button>
        <button @click="confirmDelete = false">Cancel</button>
      </div>
    </section>

    <section>
      <h2>Portable backup</h2>
      <p>Downloads one complete selected save: custom arenas, every imported image (including unused ones), its recovery draft, exhibition progress and unlockables, and a copy of global controls/audio preferences. Bundled game assets stay with the game.</p>
      <p>{{ saves.needsBackup ? 'Changes since the last backup download request.' : 'No changes since the last backup download request.' }}</p>
      <p v-if="active.lastBackup">Last download requested: {{ new Date(active.lastBackup.attemptedAt).toLocaleString() }}. Check that you retained the file.</p>
      <div class="actions">
        <button :disabled="busy" @click="run(backup)">Download Backup</button>
        <button :disabled="busy" @click="picker?.click()">Restore Backup…</button>
        <input ref="picker" type="file" accept=".vpg,application/zip" hidden @change="stageBackup" />
      </div>
      <p>Restore accepts backups up to 80 MiB with at most 192 files: JSON entries up to 64 KiB each (8 MiB in total) and up to 64 images of 4 MiB each (64 MiB in total).</p>
      <div v-if="staged" class="confirmation" role="group" aria-label="Restore backup">
        <h3>Restore “{{ staged.snapshot.save.name }}”</h3>
        <p>{{ staged.snapshot.save.arenas.length }} custom arenas, {{ staged.snapshot.save.images.length }} imported images ({{ formatBytes(libraryBytes(staged.snapshot.save.images)) }}) and {{ staged.snapshot.save.drafts.length }} recovery drafts. Exhibition: {{ formatProgressSummary(staged.snapshot.save.progress) }}. Exported {{ new Date(staged.manifest.exportedAt).toLocaleString() }}.</p>
        <label>Destination <select v-model="replace"><option :value="false">New local save (recommended)</option><option :value="true">Replace “{{ active.name }}”</option></select></label>
        <label><input v-model="restoreSettings" type="checkbox" /> Also restore global controls, audio and backup reminders</label>
        <p v-if="staged.manifest.components.controls === 1">This backup has P1 controls. Restoring global settings also resets P2–P4 to the Standard Gamepad defaults.</p>
        <p v-if="replace" class="warning">Replacing removes this save’s current custom arenas, imported images, recovery draft, exhibition progress and unlockables.</p>
        <button :disabled="busy" @click="run(restore)">Restore Backup</button>
        <button :disabled="busy" @click="staged = null">Cancel Restore</button>
      </div>
      <label><input :checked="saves.effectiveSettings.preferences.remindOnExit" type="checkbox" @change="setReminder" /> Remind me to back up on Exit</label>
    </section>

    <section>
      <h2>Custom arenas</h2>
      <p v-if="!active.arenas.length">No custom arenas in this save. Open Arena Editor to copy a bundled arena into this save.</p>
      <ul><li v-for="arena in active.arenas" :key="arena.id">{{ arena.displayName }} <button :disabled="busy" @click="deleteArenaId = arena.id">Delete…</button></li></ul>
      <div v-if="deleteArenaId" class="confirmation"><p>Delete custom arena “{{ deleteArenaId }}”?</p><button :disabled="busy" @click="deleteArena">Delete Arena</button><button @click="deleteArenaId = null">Cancel</button></div>
    </section>

    <section>
      <h2>Imported images</h2>
      <p>{{ active.images.length }} of {{ LIMITS.images }} images, {{ formatBytes(libraryBytes(active.images)) }} of 64 MiB. Imports accept PNG and JPEG. Each is re-encoded: its orientation is applied, metadata such as location is removed, and anything over 2048 px per side or 4 MiB is scaled down.</p>
      <div class="actions">
        <button :disabled="busy" @click="imagePicker?.click()">Import Image…</button>
        <input ref="imagePicker" type="file" accept="image/png,image/jpeg" hidden @change="importImage" />
      </div>
      <p v-if="!active.images.length">No imported images in this save. Import them here or from an Arena Editor texture slot.</p>
      <ul class="images">
        <li v-for="image in active.images" :key="image.id">
          <img v-if="thumbs.get(image.id)" :src="thumbs.get(image.id)" alt="" />
          <span><strong>{{ image.name }}</strong> · {{ describeImage(image) }} · {{ usageText(image.id) }}</span>
          <button :disabled="busy" @click="requestImageDelete(image)">Delete…</button>
        </li>
      </ul>
      <div v-if="deleteImage" class="confirmation" role="group" aria-label="Confirm image deletion">
        <p>Delete imported image “{{ deleteImage.name }}” from this save?</p>
        <button :disabled="busy" @click="confirmImageDelete">Delete Image</button>
        <button @click="deleteImage = null">Cancel</button>
      </div>
    </section>

    <section>
      <h2>Browser storage</h2>
      <p>{{ usage }}</p>
      <button :disabled="busy || saves.status.mode !== 'persistent'" @click="run(storageRequest)">Request Persistent Storage</button>
      <p v-if="saves.status.persistentStorage !== null">{{ saves.status.persistentStorage ? 'Persistent storage granted.' : 'Persistent storage was not granted. Keep portable backups.' }}</p>
    </section>
    <p class="hint">D-pad moves · A uses a field · left/right changes a choice · B finishes typing or goes back. Tab and mouse also work.</p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { saves, downloadBackup, importImageFile, stageBackup as readBackup, type ProgressRecord, type StagedBackup } from "@/data/save/runtime";
import { LIMITS, type LibraryImage } from "@/data/save/types";
import { describeImage, formatBytes, imageUsage, userImageRef } from "@/data/save/images";
import { acquireImageUrls, type ImageUrls } from "@/data/userImages";
import { useMenuForm } from "./menuForm";

const emit = defineEmits<{ back: [] }>();
const root = ref<HTMLElement | null>(null);
const picker = ref<HTMLInputElement | null>(null);
const imagePicker = ref<HTMLInputElement | null>(null);
const deleteImage = ref<LibraryImage | null>(null);
const thumbs = ref(new Map<string, string>());
const busy = ref(false), notice = ref(""), saveName = ref("");
const confirmDelete = ref(false), deleteArenaId = ref<string | null>(null);
const staged = ref<StagedBackup | null>(null);
const replace = ref(false), restoreSettings = ref(false), usage = ref("Storage usage unavailable.");
const workspace = computed(() => saves.workspace.value!);
const active = computed(() => saves.activeSave);
const modeLabel = computed(() => saves.status.mode === "persistent" ? "Browser storage" : "Temporary session — download a backup before leaving");
watch(() => [active.value.id, active.value.name], ([, name]) => { saveName.value = name; confirmDelete.value = false; deleteArenaId.value = null; deleteImage.value = null; }, { immediate: true });

// Thumbnails hold object URLs while shown; the next set is acquired before the previous is released.
let thumbLease: ImageUrls | null = null, thumbToken = 0;
watch(() => active.value.images.map((image) => image.id).join(","), async () => {
  const token = ++thumbToken;
  const refs = active.value.images.map((image) => userImageRef(image.id));
  const lease = await acquireImageUrls(refs);
  if (token !== thumbToken) { lease.release(); return; }
  thumbLease?.release(); thumbLease = lease;
  thumbs.value = new Map(active.value.images.flatMap((image) => { const url = lease.resolve(userImageRef(image.id)); return url ? [[image.id, url] as const] : []; }));
}, { immediate: true });
onBeforeUnmount(() => { thumbToken++; thumbLease?.release(); });
const libraryBytes = (images: LibraryImage[]) => images.reduce((sum, image) => sum + image.byteLength, 0);
function formatProgressSummary(progress: ProgressRecord): string {
  const { totalMatches, vsCpu, vsHuman } = progress.exhibition.summary;
  const matchLabel = totalMatches === 1 ? "1 match" : `${totalMatches} matches`;
  const parts = [matchLabel, `vs CPU ${vsCpu.wins}W-${vsCpu.losses}L-${vsCpu.draws}D`];
  if (vsHuman.matches > 0) parts.push(`vs Human ${vsHuman.p1Wins}P1-${vsHuman.p2Wins}P2-${vsHuman.draws}D`);
  if (progress.unlockables.unlockedIds.length > 0) {
    const count = progress.unlockables.unlockedIds.length;
    parts.push(count === 1 ? "1 unlockable" : `${count} unlockables`);
  }
  return parts.join(" · ");
}
function usageText(id: string) { const uses = imageUsage(active.value, id); return uses.length ? `Used by ${uses.join(", ")}` : "Unused"; }
function back() { if (busy.value) return; if (staged.value) staged.value = null; else emit("back"); }
useMenuForm(root, back);
async function run(action: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true; notice.value = "";
  try { await action(); }
  catch (error) { notice.value = error instanceof Error ? error.message : String(error); }
  finally { busy.value = false; }
}
function switchSave(event: Event) { const id = (event.target as HTMLSelectElement).value; void run(() => saves.switchSave(id)); }
function retry() { void run(() => saves.flush()); }
function rename() { void run(() => saves.renameSave(saveName.value)); }
function create() { void run(() => saves.createSave(saveName.value)); }
function deleteSave() { void run(async () => { await saves.deleteSave(active.value.id); confirmDelete.value = false; }); }
function deleteArena() { void run(async () => { await saves.deleteArena(deleteArenaId.value!); deleteArenaId.value = null; }); }
function setReminder(event: Event) {
  saves.settingsChanged({ ...saves.effectiveSettings, preferences: { remindOnExit: (event.target as HTMLInputElement).checked } });
}
async function backup() { await downloadBackup(); notice.value = "Backup download requested. Check that you retained the .vpg file."; }
async function stageBackup(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  await run(async () => {
    staged.value = null;
    staged.value = await readBackup(file);
    replace.value = false; restoreSettings.value = false;
  });
}
async function importImage(event: Event) {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  await run(async () => {
    const { image, duplicate } = await importImageFile(file);
    notice.value = duplicate ? `“${image.name}” is already in this save.` : `Imported “${image.name}” (${describeImage(image)}).`;
    await readUsage();
  });
}
function requestImageDelete(image: LibraryImage) {
  const uses = imageUsage(active.value, image.id);
  // Refused up front: deleting never rewrites an arena behind the player's back.
  if (uses.length) { deleteImage.value = null; notice.value = `“${image.name}” is used by ${uses.join(", ")}. Change those textures before deleting it.`; return; }
  notice.value = ""; deleteImage.value = image;
}
function confirmImageDelete() {
  const image = deleteImage.value;
  if (!image) return;
  void run(async () => { await saves.deleteImage(image.id); deleteImage.value = null; notice.value = `Deleted “${image.name}”.`; await readUsage(); });
}
async function restore() {
  if (!staged.value) return;
  await saves.restore(staged.value.snapshot, { replace: replace.value, settings: restoreSettings.value, exportedAt: staged.value.manifest.exportedAt });
  staged.value = null;
  notice.value = saves.status.mode === "persistent" ? "Backup restored and saved in this browser." : "Backup restored for this temporary session.";
}
async function storageRequest() { await saves.requestPersistentStorage(); await readUsage(); }
async function readUsage() {
  try { const estimate = await navigator.storage.estimate(); usage.value = `${((estimate.usage ?? 0) / 1048576).toFixed(1)} MiB used of ${((estimate.quota ?? 0) / 1048576).toFixed(0)} MiB available for this site.`; }
  catch { /* The usage text already explains unavailable APIs. */ }
}
onMounted(readUsage);
</script>

<style scoped>
.save-data { position: absolute; inset: 0; overflow-y: auto; padding: 2rem max(1.25rem, calc((100vw - 850px)/2)); background: #0b0e14; color: #f2f5f8; box-sizing: border-box; }
header, .actions { display: flex; align-items: center; justify-content: space-between; gap: .75rem; flex-wrap: wrap; }
h1 { font-family: var(--vpg-font-display); letter-spacing: .1em; } h2 { color: #e4c28f; }
section { border-top: 1px solid #424958; padding: .75rem 0 1.5rem; } p { line-height: 1.5; }
label { display: block; margin: .8rem 0; } input:not([type=checkbox]), select { display: block; width: min(100%, 25rem); margin-top: .4rem; padding: .55rem; box-sizing: border-box; }
button, input, select { font: inherit; color: inherit; background: #202938; border: 1px solid #738197; border-radius: .25rem; }
button { padding: .5rem .8rem; cursor: pointer; } button:disabled { opacity: .5; } :focus-visible { outline: 3px solid #e4c28f; outline-offset: 3px; }
.images { list-style: none; padding: 0; } .images li { display: flex; align-items: center; gap: .75rem; }
.images img { width: 3rem; height: 3rem; object-fit: contain; background: #202938; flex: none; } .images span { flex: 1; }
.warning { color: #ffbb9c; } .confirmation { border: 1px solid #e4c28f; padding: 1rem; margin: 1rem 0; } .hint { color: #b9c4d2; } li { margin: .5rem 0; }
</style>
