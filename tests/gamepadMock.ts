import type { Page } from "@playwright/test";

export type MockGamepadInput = {
  buttons?: Record<number, number>;
  axes?: Record<number, number>;
};

declare global {
  interface Window {
    mockGamepads: {
      connect(index: number, id: string, input?: MockGamepadInput): void;
      disconnect(index: number): void;
      input(index: number, input: MockGamepadInput): void;
    };
  }
}

export async function addGamepads(page: Page, devices: { index: number; id: string }[] = []): Promise<void> {
  await page.addInitScript(initial => {
    type Pad = Pick<Gamepad, "index" | "id" | "connected" | "mapping" | "timestamp"> & { buttons: GamepadButton[]; axes: number[] };
    const pads: (Pad | null)[] = [];
    function input(index: number, values: MockGamepadInput) {
      const pad = pads[index];
      if (!pad) throw new Error(`No mock gamepad at index ${index}`);
      for (const [n, value] of Object.entries(values.buttons ?? {})) {
        pad.buttons[Number(n)] = { value, pressed: value >= 0.5, touched: value > 0 };
      }
      for (const [n, value] of Object.entries(values.axes ?? {})) pad.axes[Number(n)] = value;
    }
    window.mockGamepads = {
      connect(index, id, values) {
        const pad: Pad = {
          index, id, connected: true, mapping: "standard", timestamp: 0, axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ value: 0, pressed: false, touched: false })),
        };
        pads[index] = pad;
        if (values) input(index, values);
        window.dispatchEvent(Object.assign(new Event("gamepadconnected"), { gamepad: pad }));
      },
      disconnect(index) {
        const pad = pads[index];
        if (!pad) throw new Error(`No mock gamepad at index ${index}`);
        pads[index] = null;
        window.dispatchEvent(Object.assign(new Event("gamepaddisconnected"), { gamepad: { ...pad, connected: false } }));
      },
      input,
    };
    Object.defineProperty(navigator, "getGamepads", {
      configurable: true,
      value: () => Array.from(pads, pad => pad ? { ...pad, buttons: [...pad.buttons], axes: [...pad.axes] } : null),
    });
    for (const { index, id } of initial) window.mockGamepads.connect(index, id);
  }, devices);
}

export async function displayFrames(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
}

export async function gamepadInput(page: Page, index: number, input: MockGamepadInput): Promise<void> {
  await page.evaluate(({ index, input }) => window.mockGamepads.input(index, input), { index, input });
  await displayFrames(page);
}
