// Captures each harness view from the BEFORE and AFTER dev servers.
//   node capture.mjs <out-dir> [name-filter]
// Env: BEFORE_URL, AFTER_URL, PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH; run from the repository root.
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const out = process.argv[2] ?? "/tmp/vpg-babylon-harness/shots";
mkdirSync(out, { recursive: true });
const trees = { before: process.env.BEFORE_URL ?? "http://127.0.0.1:8091", after: process.env.AFTER_URL ?? "http://127.0.0.1:8092" };
const shots = [
  ...["the-rock", "steve-austin", "undertaker"].map(id => ({ name: `creator_${id}`, query: `view=creator&ids=${id}&w=420&h=600` })),
  { name: "creator_the-rock_head", query: "view=creator&ids=the-rock&pose=head&w=420&h=600" },
  ...["the-rock", "steve-austin", "undertaker"].map(id => ({ name: `roster_${id}`, query: `view=roster&ids=${id}&w=420&h=600` })),
  { name: "match_rock_vs_taker", query: "view=match&ids=the-rock,undertaker&w=1280&h=800" },
  { name: "match_austin_vs_rock", query: "view=match&ids=steve-austin,the-rock&w=1280&h=800" },
];
const only = process.argv[3];
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  for (const shot of shots.filter(s => !only || s.name.includes(only))) {
    for (const [label, base] of Object.entries(trees)) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      const logs = [];
      page.on("console", message => { if (message.type() === "error") logs.push(message.text()); });
      page.on("pageerror", error => logs.push(String(error)));
      await page.goto(`${base}/harness/index.html?${shot.query}`);
      await page.waitForFunction(() => window.harness && (window.harness.ready || window.harness.error), null, { timeout: 180_000 });
      const error = await page.evaluate(() => window.harness.error);
      if (error) throw new Error(`${label} ${shot.name}: ${error}\n${logs.join("\n")}`);
      await page.waitForTimeout(500);
      await page.locator("canvas#view").screenshot({ path: `${out}/${shot.name}_${label}.png` });
      console.log(`${shot.name}_${label}.png`, logs.length ? `(${logs.length} console errors: ${logs[0].slice(0, 200)})` : "");
      await page.close();
    }
  }
} finally {
  await browser.close();
}
