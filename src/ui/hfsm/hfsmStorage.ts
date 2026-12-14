/**
 * Client-side storage adapter for the dev HFSM Editor.
 * Talks to Vite's dev-only `/__hfsm-editor` endpoints when running under `npm run dev`,
 * with bundled sample fallback and client-side JSON file import/export.
 * File: src/ui/hfsm/hfsmStorage.ts
 */
import wrestlerCoreSample from "#data/hfsm/wrestler-core.hfsm.json";
import { canonicalizeHfsmDocument, parseHfsmDocument, parseHfsmJson, serializeHfsmDocument } from "@/game/hfsm/model";
import { WRESTLER_CORE_REGISTRY_ID } from "@/game/hfsm/sampleRegistry";
import type { HfsmDocument } from "@/game/hfsm/types";

export interface HfsmModelSummary {
  readonly id: string;
  readonly name: string;
  readonly path: string;
  readonly stateCount: number;
  readonly transitionCount: number;
}

export interface HfsmSaveResult {
  readonly ok: boolean;
  readonly created: boolean;
  readonly id: string;
  readonly path: string;
}

const ENDPOINT = "/__hfsm-editor";

export function bundledSampleHfsm(): HfsmDocument {
  return parseHfsmDocument(wrestlerCoreSample);
}

export function createBlankHfsmDocument(id: string, name: string): HfsmDocument {
  return canonicalizeHfsmDocument({
    $schema: "../schemas/hfsm.schema.json",
    schemaVersion: 1,
    id,
    name,
    description: "Custom HFSM machine created in the VPG HFSM Editor.",
    registryId: WRESTLER_CORE_REGISTRY_ID,
    initialStateId: "standing",
    states: [
      {
        id: "standing",
        label: "Standing",
        kind: "group",
        parentId: null,
        initialStateId: "standing_neutral",
        layout: { x: 80, y: 80, width: 340, height: 180 },
      },
      {
        id: "standing_neutral",
        label: "Neutral",
        kind: "leaf",
        parentId: "standing",
        numericId: 1,
        layout: { x: 120, y: 145, width: 150, height: 52 },
      },
    ],
    transitions: [],
  });
}

export async function checkHfsmServerWritable(): Promise<boolean> {
  try {
    const response = await fetch(`${ENDPOINT}/status`, { method: "GET" });
    if (!response.ok) return false;
    const body = (await response.json()) as { writable?: boolean };
    return Boolean(body.writable);
  } catch {
    return false;
  }
}

export async function listHfsmModels(): Promise<HfsmModelSummary[]> {
  try {
    const response = await fetch(`${ENDPOINT}/list`, { method: "GET" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = (await response.json()) as { models?: HfsmModelSummary[] };
    return body.models ?? [];
  } catch {
    const sample = bundledSampleHfsm();
    return [
      {
        id: sample.id,
        name: sample.name,
        path: "data/hfsm/wrestler-core.hfsm.json",
        stateCount: sample.states.length,
        transitionCount: sample.transitions.length,
      },
    ];
  }
}

export async function loadHfsmModel(id: string): Promise<HfsmDocument> {
  try {
    const response = await fetch(`${ENDPOINT}/load?id=${encodeURIComponent(id)}`, { method: "GET" });
    if (!response.ok) {
      const err = (await response.json().catch(() => ({}))) as { error?: string };
      throw new Error(err.error ?? `Failed to load "${id}" (HTTP ${response.status}).`);
    }
    const body = (await response.json()) as { model: unknown };
    return parseHfsmDocument(body.model);
  } catch (error) {
    if (id === "wrestler-core") return bundledSampleHfsm();
    throw error;
  }
}

export async function saveHfsmModel(doc: HfsmDocument): Promise<HfsmSaveResult> {
  const canonical = canonicalizeHfsmDocument(doc);
  const response = await fetch(`${ENDPOINT}/save`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model: canonical }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    created?: boolean;
    id?: string;
    path?: string;
    error?: string;
    details?: string[];
  };
  if (!response.ok || !body.ok) {
    const detailText = body.details?.length ? ` (${body.details.join("; ")})` : "";
    throw new Error(`${body.error ?? `Save failed (HTTP ${response.status})`}${detailText}`);
  }
  return {
    ok: true,
    created: Boolean(body.created),
    id: body.id ?? canonical.id,
    path: body.path ?? `data/hfsm/${canonical.id}.hfsm.json`,
  };
}

export function downloadHfsmJson(doc: HfsmDocument): void {
  const text = serializeHfsmDocument(doc);
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `${doc.id || "machine"}.hfsm.json`;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function readHfsmFile(file: File): Promise<HfsmDocument> {
  const text = await file.text();
  return parseHfsmJson(text);
}
