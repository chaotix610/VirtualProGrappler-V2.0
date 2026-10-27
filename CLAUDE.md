# Virtual Pro Grappler V2

Work only inside this project directory.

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
`dist/`. See the Git note in [docs/HANDOFF.md](docs/HANDOFF.md#validation-and-session-notes).

Start each session from [docs/HANDOFF.md](docs/HANDOFF.md).
