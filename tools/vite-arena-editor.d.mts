/**
 * Development tooling module. Teaching focus: how Vite or the test harness supplies a safe development-only boundary around the application.
 * File: tools/vite-arena-editor.d.mts
 *
 * Read the public types and exported functions first; callers show how this
 * module participates in the larger data → rules → presentation pipeline.
 */
import type { Plugin } from "vite";

/**
 * Dev-only Vite plugin serving the Arena Editor's save endpoint.
 *
 * Applies on `serve` only, so it is absent from production builds.
 */
export function arenaEditorPlugin(): Plugin;
