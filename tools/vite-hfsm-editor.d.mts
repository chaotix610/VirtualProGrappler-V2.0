import type { Plugin } from "vite";

export interface HfsmEditorHandlerResult {
  status: number;
  payload: Record<string, unknown>;
}

export interface HfsmEditorHandlers {
  listModels(): Array<{
    id: string;
    name: string;
    path: string;
    stateCount: number;
    transitionCount: number;
  }>;
  loadModel(id: string | null): HfsmEditorHandlerResult;
  saveModel(model: unknown): HfsmEditorHandlerResult;
}

export function createHfsmEditorHandlers(options?: {
  hfsmDir?: string;
  schemaPath?: string;
}): HfsmEditorHandlers;

export function hfsmEditorPlugin(): Plugin;
