import { shallowRef } from "vue";
import type { BundledWrestlerEditRecord, CreatedWrestlerRecord } from "./save/wrestlerSchema";

interface UserRoster {
  readonly wrestlers: readonly CreatedWrestlerRecord[];
  readonly bundledEdits: readonly BundledWrestlerEditRecord[];
}

const roster = shallowRef<UserRoster>({ wrestlers: [], bundledEdits: [] });

/** Publish the committed wrestler records for the selected save together. */
export function publishUserWrestlers(
  wrestlers: readonly CreatedWrestlerRecord[], bundledEdits: readonly BundledWrestlerEditRecord[],
): void {
  roster.value = structuredClone({ wrestlers, bundledEdits });
}

export function userWrestlers(): readonly CreatedWrestlerRecord[] {
  return roster.value.wrestlers;
}

export function userWrestlerById(id: string): CreatedWrestlerRecord | null {
  return userWrestlers().find(wrestler => wrestler.id === id) ?? null;
}

export function bundledWrestlerEdits(): readonly BundledWrestlerEditRecord[] {
  return roster.value.bundledEdits;
}

export function bundledWrestlerEditById(id: string): BundledWrestlerEditRecord | null {
  return bundledWrestlerEdits().find(wrestler => wrestler.id === id) ?? null;
}
