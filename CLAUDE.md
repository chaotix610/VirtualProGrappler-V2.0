# Virtual Pro Grappler V2

Work only inside this project directory.

`CLAUDE.md` (Claude), `AGENTS.md` (GPT/Codex) and `GEMINI.md` (Gemini) carry
the same rules. Keep them in sync.

## Toolchain

This project uses **npm, Vite, Vitest, vue-tsc and Playwright**. It does not
use Bun. Ignore any Bun instructions inherited from a parent directory's
CLAUDE.md, and do not migrate the project to Bun.

Use the existing `package.json` scripts:

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the Vite dev server (`http://localhost:8080`) |
| `npm test` | Run the Vitest suite once |
| `npx vitest run <file>` | Run selected test files |
| `npm run typecheck` | Check Vue and TypeScript types (`vue-tsc --noEmit`) |
| `npm run build` | Typecheck, then build into `dist/` |
| `npm run test:browser` | Build, then run the Playwright Chromium tests |

`dist/` and `node_modules/` are tracked in Git, so builds and test runs change
tracked files. Check a build with
`npx vite build --outDir <temporary dir> --emptyOutDir` instead of writing to
`dist/`. Run the full unit suite with `npx vitest run --maxWorkers=2` (default
workers can run out of memory on this machine), then restore its tracked cache:
`git checkout -- node_modules/.vite/vitest && git clean -fq -- node_modules/.vitest-cache`.
See the Git note in [docs/HANDOFF.md](docs/HANDOFF.md#validation-and-session-notes).

Start each session from [docs/HANDOFF.md](docs/HANDOFF.md). Before any other
work, follow the plan's
[session-start steps](docs/IMPLEMENTATION-PLAN.md#start-of-every-session):
find the next step, and if it recommends a different model or a tool you
lack, tell the user why and ask whether to continue or stop. If the step needs
Blender, first try to connect to it ([below](#blender)); Blender counts as a
missing tool only if that attempt fails.

## Blender

When a step or task needs Blender, Claude and Gemini try to connect to it
through the Blender MCP server before reporting it as not connected. The
server reaches the Blender add-on at `localhost:9876`.

1. Call the Blender MCP's `get_scene_info` (load the tool first if your client
   defers MCP tools). A reply means Blender is connected. `get_addon_status`
   can report a failed protocol handshake while the other tools work, so do
   not judge the connection by it alone.
2. If the call fails, check the port with `ss -ltn 'sport = :9876'`. If no
   `LISTEN` line appears, ask the user to open Blender and start the MCP
   add-on's server on port 9876, then try again.
3. If it still fails, Blender is not connected: tell the user and ask whether
   to continue or stop, as the session-start steps describe.

Do not run `uvx mcp-for-blender install-addon` or otherwise change the user's
Blender setup without asking.
