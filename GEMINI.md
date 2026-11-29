# Virtual Pro Grappler V2: Gemini instructions

Work only inside this project directory.

`AGENTS.md` (GPT/Codex), `GEMINI.md` (Gemini) and `CLAUDE.md` (Claude) carry
the same rules. Keep them in sync.

## Start of every session

Before any other work, follow the
[session-start steps](docs/IMPLEMENTATION-PLAN.md#start-of-every-session) in
the implementation plan:

1. Find the next step: the first row in
   [the queue](docs/IMPLEMENTATION-PLAN.md#the-queue) not marked **Done**.
2. Tell the user the step and the model it recommends. If the step needs
   Blender, Claude and Gemini first try to connect to it ([below](#blender)).
   If you are a different model, or a tool the step needs is still not
   connected, say which model is recommended and why, and **ask whether to
   continue or stop**.
   Wait for the answer. Recommendations are not assignments: if the user says
   continue, do the step.
3. Read [docs/HANDOFF.md](docs/HANDOFF.md) and the step's entry files and specs
   before working. At the end, update the step's status as the plan describes.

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
   to continue or stop, as session-start step 2 describes.

Do not run `uvx mcp-for-blender install-addon` or otherwise change the user's
Blender setup without asking.

## Toolchain

This project uses **npm, Vite, Vitest, vue-tsc and Playwright**. It does not
use Bun; do not migrate it to Bun.

| Command | Purpose |
| --- | --- |
| `npm install` | Install dependencies |
| `npm run dev` | Start the Vite dev server (`http://localhost:8080`) |
| `npx vitest run --maxWorkers=2` | Run the unit suite (default workers can run out of memory on this machine) |
| `npx vitest run <file>` | Run selected test files |
| `npm run typecheck` | Check Vue and TypeScript types (`vue-tsc --noEmit`) |
| `npm run test:browser:combat` | Run the development-server combat Chromium tests |

`dist/` and `node_modules/` are tracked in Git, so builds and test runs change
tracked files. Check a build with
`npx vite build --outDir <temporary dir> --emptyOutDir` instead of writing to
`dist/`. After a Vitest run, restore its tracked cache:
`git checkout -- node_modules/.vite/vitest && git clean -fq -- node_modules/.vitest-cache`.
See the Git note in [docs/HANDOFF.md](docs/HANDOFF.md#validation-and-session-notes).
