import { shallowRef } from "vue";
import type { BundledWrestlerEditRecord, CreatedWrestlerRecord } from "./save/types";

const published = shallowRef<{
  created: readonly CreatedWrestlerRecord[];
  edits: readonly BundledWrestlerEditRecord[];
}>({ created: [], edits: [] });

/** Replace both lists together when the active save changes. */
export function publishUserWrestlers(
  created: readonly CreatedWrestlerRecord[], edits: readonly BundledWrestlerEditRecord[],
): void {
  published.value = { created: Object.freeze([...created]), edits: Object.freeze([...edits]) };
}

export function userWrestlers(): readonly CreatedWrestlerRecord[] { return published.value.created; }
export function bundledWrestlerEdits(): readonly BundledWrestlerEditRecord[] { return published.value.edits; }
export function userWrestlerById(id: string): CreatedWrestlerRecord | undefined { return userWrestlers().find(record => record.id === id); }
export function bundledWrestlerEditById(id: string): BundledWrestlerEditRecord | undefined { return bundledWrestlerEdits().find(record => record.id === id); }
