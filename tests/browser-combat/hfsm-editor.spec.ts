import { existsSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";

test("HFSM Editor opens sample model, edits states/transitions, validates, saves/reopens, and runs live simulation", async ({ page }) => {
  const tempModelId = `pw_hfsm_temp_${Date.now()}`;
  const tempFile = join(process.cwd(), "data", "hfsm", `${tempModelId}.hfsm.json`);

  try {
    await page.goto("/?hfsm=1");
    await expect(page.getByTestId("hfsm-editor")).toBeVisible();
    await expect(page.getByTestId("hfsm-state-standing")).toBeVisible();
    await expect(page.getByTestId("hfsm-state-standing_neutral")).toBeVisible();
    await expect(page.getByTestId("hfsm-state-grappled")).toBeVisible();
    await expect(page.getByTestId("hfsm-state-recovering")).toBeVisible();

    // Verify sample validates cleanly
    await page.getByTestId("tab-diagnostics").click();
    await expect(page.getByTestId("hfsm-diagnostics")).toContainText("Valid HFSM — no errors or warnings");

    // Live simulation using the real HfsmRuntime
    await page.getByTestId("tab-simulate").click();
    await expect(page.getByTestId("sim-active-path")).toContainText("Standing › Neutral");
    await page.getByTestId("sim-event-MOVE_INPUT").click();
    await expect(page.getByTestId("sim-active-path")).toContainText("Standing › Moving");
    await page.getByTestId("sim-event-TAKE_HEAVY_HIT").click();
    await expect(page.getByTestId("sim-active-path")).toContainText("Stunned");

    // Switch back to Inspector, create a new model, add & rename a state, connect transition, save & reopen
    await page.getByTestId("tab-inspector").click();
    await page.getByTestId("hfsm-new-btn").click();

    // Update machine ID to a temporary test ID so tracked data/hfsm/wrestler-core.hfsm.json is untouched
    const idInput = page.locator(".hfsm-inspector input[type='text']").nth(1);
    await idInput.fill(tempModelId);

    // Add a leaf state and rename it
    await page.getByTestId("hfsm-add-leaf-btn").click();
    await page.getByTestId("inspector-state-label").fill("Taunting");
    await expect(page.getByTestId("hfsm-state-new_state")).toContainText("Taunting");

    // Verify unreachable warning appears before connecting
    await page.getByTestId("tab-diagnostics").click();
    await expect(page.getByTestId("hfsm-diagnostics")).toContainText("UNREACHABLE_STATE");

    // Connect Standing -> new_state so it becomes reachable (click group header so nested leaf doesn't cover center)
    await page.getByTestId("hfsm-connect-btn").click();
    await page.getByTestId("hfsm-group-header-standing").click();
    await page.getByTestId("hfsm-state-new_state").click();

    // Diagnostics should now be clean
    await page.getByTestId("tab-diagnostics").click();
    await expect(page.getByTestId("hfsm-diagnostics")).toContainText("Valid HFSM — no errors or warnings");

    // Save to dev server and reopen to verify persistence round-trip
    await page.getByTestId("hfsm-save-btn").click();
    await expect(page.getByTestId("hfsm-status")).toContainText(`Saved to data/hfsm/${tempModelId}.hfsm.json`);
    expect(existsSync(tempFile)).toBe(true);

    // Switch to wrestler-core and then back to tempModelId to prove full reopen from disk
    await page.getByTestId("hfsm-model-select").selectOption("wrestler-core");
    await expect(page.getByTestId("hfsm-state-executing_move")).toBeVisible();
    await page.getByTestId("hfsm-model-select").selectOption(tempModelId);
    await expect(page.getByTestId("hfsm-state-new_state")).toContainText("Taunting");
  } finally {
    if (existsSync(tempFile)) unlinkSync(tempFile);
  }
});
