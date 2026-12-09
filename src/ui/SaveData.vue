<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/SaveData.vue -->
<template>
  <ConfigScreenShell aria-label="Save Data" screen-class="save-data">
    <template #stage>
      <ConfigPreviewBooth layout="framed-center" />
    </template>
    <div ref="root" class="save-data__frame">
      <ConfigBreadcrumbHeader top="COMMISSIONER" second="Save Data" back-label="Back" :back-disabled="busy" @back="back" />
      <div class="save-data__content">
        <div class="save-data__status">
          <p role="status">{{ modeLabel }} · {{ saves.status.pending ? 'Saving…' : saves.status.unsaved ? 'Changes waiting to save' : saves.status.mode === 'persistent' ? 'Saved in this browser' : 'Kept for this session' }}</p>
          <p v-if="saves.status.reason" class="warning">{{ saves.status.reason }}</p>
          <p v-if="saves.status.error" class="warning" role="alert">{{ saves.status.error }} <ConfigMenuBar variant="category" :disabled="busy" @click="retry">Retry saving</ConfigMenuBar></p>
          <p v-if="notice" role="status">{{ notice }}</p>
        </div>
        <div class="save-data__panels">
          <section>
            <h2>Local saves</h2>
            <label class="save-data__field">
              <span>Selected save</span>
              <select :value="active.id" :disabled="busy" @change="switchSave">
                <option v-for="save in workspace.saves" :key="save.id" :value="save.id">{{ save.name }}</option>
              </select>
            </label>
            <label class="save-data__field"><span>Save name</span><input v-model="saveName" maxlength="160" :disabled="busy" /></label>
            <div class="actions">
              <ConfigMenuBar variant="category" :disabled="busy || !saveName.trim()" @click="rename">Rename</ConfigMenuBar>
              <ConfigMenuBar variant="category" accent-left :disabled="busy || !saveName.trim() || workspace.saves.length >= LIMITS.saves" @click="create">Create New Save</ConfigMenuBar>
              <ConfigMenuBar variant="category" danger :disabled="busy || workspace.saves.length < 2" @click="confirmDelete = true">Delete Selected Save…</ConfigMenuBar>
            </div>
            <div v-if="confirmDelete" class="confirmation" role="group" aria-label="Confirm save deletion">
              <p>Delete “{{ active.name }}” and its custom arenas, created and edited wrestlers, imported images, recovery draft, exhibition progress and unlockables? Images another save also uses stay with that save.</p>
              <ConfigMenuBar variant="category" danger :disabled="busy" @click="deleteSave">Delete Save</ConfigMenuBar>
              <ConfigMenuBar variant="category" @click="confirmDelete = false">Cancel</ConfigMenuBar>
            </div>
          </section>

          <section>
            <h2>Exhibition Summary</h2>
            <p>Exhibition progress: {{ formatProgressSummary(active.progress) }}.</p>
          </section>

          <section>
            <h2>Backup &amp; Restore</h2>
            <p>Downloads one complete selected save: custom arenas, created and edited wrestlers, every imported image (including unused ones), its recovery draft, exhibition progress and unlockables, and a copy of global controls/audio preferences. Bundled game assets stay with the game.</p>
            <p>{{ saves.needsBackup ? 'Changes since the last backup download request.' : 'No changes since the last backup download request.' }}</p>
            <p v-if="active.lastBackup">Last download requested: {{ new Date(active.lastBackup.attemptedAt).toLocaleString() }}. Check that you retained the file.</p>
            <div class="actions">
              <ConfigMenuBar variant="category" :disabled="busy" @click="run(backup)">Download Backup</ConfigMenuBar>
              <ConfigMenuBar variant="category" :disabled="busy" @click="picker?.click()">Restore Backup…</ConfigMenuBar>
              <input ref="picker" type="file" accept=".vpg,application/zip" hidden @change="stageBackup" />
            </div>
            <p>Restore accepts backups up to {{ formatBytes(LIMITS.archiveBytes) }} and {{ LIMITS.entries }} files. JSON entries can be up to {{ formatBytes(LIMITS.entryBytes) }} each ({{ formatBytes(LIMITS.jsonBytes) }} total). Up to {{ LIMITS.images }} images can be {{ formatBytes(LIMITS.imageBytes) }} each ({{ formatBytes(LIMITS.libraryBytes) }} total).</p>
            <div v-if="staged" class="confirmation" role="group" aria-label="Restore backup">
              <h3>Restore “{{ staged.snapshot.save.name }}”</h3>
              <p>{{ staged.snapshot.save.arenas.length }} custom arenas, {{ staged.snapshot.save.images.length }} imported images ({{ formatBytes(libraryBytes(staged.snapshot.save.images)) }}), {{ staged.snapshot.save.drafts.length }} recovery drafts, {{ staged.snapshot.save.wrestlers.length }} created wrestlers and {{ staged.snapshot.save.bundledWrestlerEdits.length }} bundled wrestler edits. Exhibition: {{ formatProgressSummary(staged.snapshot.save.progress) }}. Exported {{ new Date(staged.manifest.exportedAt).toLocaleString() }}.</p>
              <label class="save-data__field"><span>Destination</span><select v-model="replace"><option :value="false">New local save (recommended)</option><option :value="true">Replace “{{ active.name }}”</option></select></label>
              <label><input v-model="restoreSettings" type="checkbox" /> Also restore global controls, audio and backup reminders</label>
              <p v-if="staged.manifest.components.controls === 1">This backup has P1 controls. Restoring global settings also resets P2–P4 to the Standard Gamepad defaults.</p>
              <p v-if="replace" class="warning">Replacing removes this save’s current custom arenas, created and edited wrestlers, imported images, recovery draft, exhibition progress and unlockables.</p>
              <ConfigMenuBar variant="category" :disabled="busy" @click="run(restore)">Restore Backup</ConfigMenuBar>
              <ConfigMenuBar variant="category" :disabled="busy" @click="staged = null">Cancel Restore</ConfigMenuBar>
            </div>
          </section>

          <section>
            <h2>Custom wrestlers</h2>
            <p v-if="!active.wrestlers.length && !active.bundledWrestlerEdits.length">No created or edited wrestlers in this save. Open Character Editor to create a custom wrestler.</p>
            <p v-else>{{ active.wrestlers.length }} of {{ LIMITS.wrestlers }} created wrestlers, {{ active.bundledWrestlerEdits.length }} bundled roster edits.</p>
            <ul v-if="active.wrestlers.length" class="wrestler-library">
              <li v-for="wrestler in active.wrestlers" :key="wrestler.id">
                <span>{{ wrestler.displayName }} · {{ wrestler.combatProfile.weightLb }} lb</span>
                <ConfigMenuBar variant="category" danger :disabled="busy" @click="deleteWrestlerTarget = wrestler">Delete…</ConfigMenuBar>
              </li>
            </ul>
            <div v-if="deleteWrestlerTarget" class="confirmation" role="group" aria-label="Confirm wrestler deletion">
              <p>Delete created wrestler “{{ deleteWrestlerTarget.displayName }}”? Past exhibition match history keeps its recorded name.</p>
              <ConfigMenuBar variant="category" danger :disabled="busy" @click="deleteWrestler">Delete Wrestler</ConfigMenuBar>
              <ConfigMenuBar variant="category" @click="deleteWrestlerTarget = null">Cancel</ConfigMenuBar>
            </div>
          </section>

          <section>
            <h2>Custom arenas</h2>
            <p v-if="!active.arenas.length">No custom arenas in this save. Open Arena Editor to copy a bundled arena into this save.</p>
            <ul class="arena-library">
              <li v-for="arena in active.arenas" :key="arena.id">
                <span>{{ arena.displayName }}</span>
                <ConfigMenuBar variant="category" danger :disabled="busy" @click="deleteArenaId = arena.id">Delete…</ConfigMenuBar>
              </li>
            </ul>
            <div v-if="deleteArenaId" class="confirmation"><p>Delete custom arena “{{ deleteArenaId }}”?</p><ConfigMenuBar variant="category" danger :disabled="busy" @click="deleteArena">Delete Arena</ConfigMenuBar><ConfigMenuBar variant="category" @click="deleteArenaId = null">Cancel</ConfigMenuBar></div>
          </section>

          <section>
            <h2>Imported images</h2>
            <p>{{ active.images.length }} of {{ LIMITS.images }} images, {{ formatBytes(libraryBytes(active.images)) }} of 64 MiB. Imports accept PNG and JPEG. Each is re-encoded: its orientation is applied, metadata such as location is removed, and anything over 2048 px per side or 4 MiB is scaled down.</p>
            <div class="actions">
              <ConfigMenuBar variant="category" :disabled="busy" @click="imagePicker?.click()">Import Image…</ConfigMenuBar>
              <input ref="imagePicker" type="file" accept="image/png,image/jpeg" hidden @change="importImage" />
            </div>
            <p v-if="!active.images.length">No imported images in this save. Import them here or from an Arena Editor texture slot.</p>
            <ul class="images">
              <li v-for="image in active.images" :key="image.id">
                <img v-if="thumbs.get(image.id)" :src="thumbs.get(image.id)" alt="" />
                <span><strong>{{ image.name }}</strong> · {{ describeImage(image) }} · {{ usageText(image.id) }}</span>
                <ConfigMenuBar variant="category" :disabled="busy" @click="requestImageDelete(image)">Delete…</ConfigMenuBar>
              </li>
            </ul>
            <div v-if="deleteImage" class="confirmation" role="group" aria-label="Confirm image deletion">
              <p>Delete imported image “{{ deleteImage.name }}” from this save?</p>
              <ConfigMenuBar variant="category" danger :disabled="busy" @click="confirmImageDelete">Delete Image</ConfigMenuBar>
              <ConfigMenuBar variant="category" @click="deleteImage = null">Cancel</ConfigMenuBar>
            </div>
          </section>

          <section>
            <h2>Exit Reminder</h2>
            <label><input :checked="saves.effectiveSettings.preferences.remindOnExit" type="checkbox" @change="setReminder" /> Remind me to back up on Exit</label>
          </section>

          <section>
            <h2>Browser storage</h2>
            <p>{{ usage }}</p>
            <ConfigMenuBar variant="category" :disabled="busy || saves.status.mode !== 'persistent'" @click="run(storageRequest)">Request Persistent Storage</ConfigMenuBar>
            <p v-if="saves.status.persistentStorage !== null">{{ saves.status.persistentStorage ? 'Persistent storage granted.' : 'Persistent storage was not granted. Keep portable backups.' }}</p>
          </section>
        </div>
      </div>
    </div>
    <template #footer>
      <ConfigControllerBar :hints="controllerHints" />
    </template>
  </ConfigScreenShell>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { saves, downloadBackup, importImageFile, stageBackup as readBackup, type ProgressRecord, type StagedBackup } from "@/data/save/runtime";
import { LIMITS, type CreatedWrestlerRecord, type LibraryImage } from "@/data/save/types";
import { describeImage, formatBytes, imageUsage, userImageRef } from "@/data/save/images";
import { acquireImageUrls, type ImageUrls } from "@/data/userImages";
import { useMenuForm } from "./menuForm";
import type { ControllerHintItem } from "./controllerIcons";
import {
  ConfigBreadcrumbHeader, ConfigControllerBar, ConfigMenuBar, ConfigPreviewBooth, ConfigScreenShell,
} from "./configuration-menus";

const controllerHints: readonly ControllerHintItem[] = [
  { icons: ["dPad"], label: "Move / change" },
  { icons: ["a"], label: "Use" },
  { icons: ["b"], label: "Finish typing / back" },
];

const emit = defineEmits<{ back: [] }>();
const root = ref<HTMLElement | null>(null);
const picker = ref<HTMLInputElement | null>(null);
const imagePicker = ref<HTMLInputElement | null>(null);
const deleteImage = ref<LibraryImage | null>(null);
const thumbs = ref(new Map<string, string>());
const busy = ref(false), notice = ref(""), saveName = ref("");
const confirmDelete = ref(false), deleteArenaId = ref<string | null>(null), deleteWrestlerTarget = ref<CreatedWrestlerRecord | null>(null);
const staged = ref<StagedBackup | null>(null);
const replace = ref(false), restoreSettings = ref(false), usage = ref("Storage usage unavailable.");
const workspace = computed(() => saves.workspace.value!);
const active = computed(() => saves.activeSave);
const modeLabel = computed(() => saves.status.mode === "persistent" ? "Browser storage" : "Temporary session — download a backup before leaving");
watch(() => [active.value.id, active.value.name], ([, name]) => { saveName.value = name; confirmDelete.value = false; deleteArenaId.value = null; deleteWrestlerTarget.value = null; deleteImage.value = null; }, { immediate: true });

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
function deleteWrestler() { void run(async () => { const target = deleteWrestlerTarget.value; if (!target) return; await saves.deleteWrestler(target.id); deleteWrestlerTarget.value = null; notice.value = `Deleted “${target.displayName}”.`; }); }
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
.save-data__frame {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.save-data__content {
  position: absolute;
  inset: var(--vpg-cfg-header-height) 0 calc(var(--vpg-cfg-footer-height) + 0.5rem);
  z-index: 6;
  width: min(64rem, calc(100% - 2rem));
  margin-inline: auto;
  padding: 0.2rem 0.55rem 0.55rem;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  pointer-events: auto;
}

.save-data__status,
.save-data__panels {
  border: 2px solid var(--vpg-cfg-frame-border);
  background: var(--vpg-cfg-panel-bg);
  box-shadow: 0 0 24px var(--vpg-cfg-frame-glow);
}

.save-data__status {
  padding: 0.55rem 0.75rem;
  color: var(--vpg-cfg-accent-lime);
  overflow-wrap: anywhere;
}

.save-data__status p + p {
  margin-top: 0.25rem;
}

.save-data__panels {
  min-height: 0;
  overflow: auto;
  padding: 0.65rem 0.75rem;
  scrollbar-color: var(--vpg-cfg-frame-border) transparent;
}

section + section {
  margin-top: 1rem;
}

h2 {
  padding: 0.4rem 0.7rem;
  background: var(--vpg-cfg-bar-idle);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: var(--vpg-cfg-accent-lime);
  font-family: var(--vpg-font-cfg-display);
  font-size: 1.15rem;
  font-weight: 400;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

h3 {
  color: var(--vpg-cfg-crumb-primary);
  font-weight: 400;
}

section p { margin-block: 0.5rem; }
p { line-height: 1.45; }

label {
  display: block;
  margin: 0.5rem 0;
}

.save-data__field {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.55rem;
  max-width: 34rem;
  padding: 0.35rem 0.55rem;
  background: var(--vpg-cfg-bar-idle);
}

.save-data__field:focus-within {
  color: var(--vpg-cfg-text-active);
  background: var(--vpg-cfg-bar-active);
}

input:not([type=checkbox], [type=file]),
select {
  width: min(62%, 23rem);
  min-width: 0;
  padding: 0.4rem 0.55rem;
  font: inherit;
  color: var(--vpg-cfg-text);
  border: 1px solid var(--vpg-cfg-frame-border);
  background: var(--vpg-cfg-modal-bg);
}

input[type=checkbox] { accent-color: var(--vpg-cfg-accent-lime); }

.actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
}

.save-data__content :deep(.game-bar) {
  display: inline-flex;
  width: auto;
  min-height: 2.25rem;
  padding: 0.32rem 0.65rem;
}

.images, .arena-library, .wrestler-library {
  list-style: none;
}

.images li, .arena-library li, .wrestler-library li {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  margin-top: 0.4rem;
  padding: 0.25rem 0.5rem;
  border: 1px solid rgba(204, 168, 255, 0.35);
  background: rgba(34, 76, 150, 0.4);
}

.images img {
  width: 3rem;
  height: 3rem;
  object-fit: contain;
  background: var(--vpg-cfg-modal-bg);
  flex: none;
}

.images span, .arena-library span, .wrestler-library span {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.images button, .arena-library button, .wrestler-library button { flex: none; }
.warning { color: var(--vpg-cfg-accent-amber); }

.confirmation {
  margin: 0.6rem 0;
  padding: 0.7rem;
  border: 2px solid var(--vpg-cfg-frame-border);
  background: var(--vpg-cfg-modal-bg);
}

.confirmation :deep(.game-bar + .game-bar) { margin-left: 0.5rem; }

@media (max-width: 440px) {
  .save-data__content { width: calc(100% - 0.65rem); }
  .images li { flex-wrap: wrap; }
}
</style>
