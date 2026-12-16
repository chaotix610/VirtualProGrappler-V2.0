import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { compileScript, parse } from "vue/compiler-sfc";
import * as Vue from "vue";
import { describe, expect, it, vi } from "vitest";
import { resolveAsset } from "@/data/assets";
import { isMenuLeft, isMenuRight, menuDirection } from "@/game/VirtualController";
import { loadControllerIcons, type ControllerIconKey } from "@/ui/controllerIcons";
import {
  nextNavigationTarget, nextSpatialTarget, type NavigationBox, type NavigationTarget,
} from "@/ui/spatialNavigation";

// Compile the real SFCs and mount their templates on Vue's in-memory renderer.
interface TestNode {
  type: string;
  props: Record<string, unknown>;
  children: TestNode[];
  text: string;
  parent: TestNode | null;
  style: Record<string, string>;
}

function testNode(type: string, text = ""): TestNode {
  return { type, props: {}, children: [], text, parent: null, style: {} };
}

function detach(child: TestNode): void {
  const parent = child.parent;
  if (!parent) return;
  parent.children.splice(parent.children.indexOf(child), 1);
  child.parent = null;
}

const renderer = Vue.createRenderer<TestNode, TestNode>({
  createElement: type => testNode(type),
  createText: text => testNode("#text", text),
  createComment: text => testNode("#comment", text),
  setText: (node, text) => { node.text = text; },
  setElementText: (element, text) => {
    for (const child of element.children) child.parent = null;
    element.children = [];
    if (text) {
      const child = testNode("#text", text);
      child.parent = element;
      element.children.push(child);
    }
  },
  insert: (child, parent, anchor) => {
    detach(child);
    const index = anchor ? parent.children.indexOf(anchor) : -1;
    if (index < 0) parent.children.push(child);
    else parent.children.splice(index, 0, child);
    child.parent = parent;
  },
  remove: detach,
  parentNode: node => node.parent,
  nextSibling: node => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  patchProp: (element, key, _previous, next) => {
    if (next === null || next === undefined) delete element.props[key];
    else element.props[key] = next;
  },
});

function loadComponent(path: string): Vue.Component {
  const filename = fileURLToPath(new URL(`../../src/ui/${path}`, import.meta.url));
  const { descriptor, errors } = parse(readFileSync(filename, "utf8"), { filename });
  if (errors.length) throw errors[0];
  const script = compileScript(descriptor, {
    id: path, inlineTemplate: true, templateOptions: { compilerOptions: { hoistStatic: false } },
  });
  const { outputText } = ts.transpileModule(script.content, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  });
  const modules: Record<string, unknown> = {
    vue: Vue,
    "@/data/assets": { resolveAsset },
    "@/ui/controllerIcons": { loadControllerIcons },
  };
  const exports: Record<string, unknown> = {};
  const load = (id: string) => {
    if (id in modules) return modules[id];
    const componentPath = id.startsWith("@/ui/") ? id.slice(5) : new URL(id, `file:///${path}`).pathname.slice(1);
    if (id.endsWith(".vue")) return loadComponent(componentPath);
    throw new Error(`${path} imports "${id}" at runtime`);
  };
  new Function("require", "module", "exports", outputText)(load, { exports }, exports);
  return exports.default as Vue.Component;
}

function mount(component: Vue.Component, initial: Record<string, unknown>, slots?: Record<string, () => Vue.VNode>) {
  const props = Vue.reactive({ ...initial });
  const warnings: string[] = [];
  const root = testNode("#root");
  const app = renderer.createApp({ render: () => Vue.h(component, props, slots) });
  app.config.warnHandler = message => { warnings.push(message); };
  app.mount(root);
  return { root, props, warnings, unmount: () => app.unmount() };
}

function textOf(node: TestNode): string {
  if (node.type === "#text") return node.text;
  if (node.type === "#comment") return "";
  return node.children.map(textOf).join("");
}

const squash = (text: string) => text.replace(/\s+/g, " ").trim();

function findAll(node: TestNode, match: (node: TestNode) => boolean): TestNode[] {
  return [...(match(node) ? [node] : []), ...node.children.flatMap(child => findAll(child, match))];
}

function nodeWithClass(root: TestNode, className: string): TestNode {
  const found = findAll(root, node => String(node.props.class ?? "").split(" ").includes(className));
  if (found.length !== 1) throw new Error(`Expected one .${className}, found ${found.length}`);
  return found[0];
}

function click(node: TestNode): void {
  (node.props.onClick as (event: unknown) => void)({ target: node });
}

const menu = (name: string) => loadComponent(`configuration-menus/${name}.vue`);

describe("configuration menu navigation", () => {
  const targets: NavigationTarget[] = [
    { id: "controller:b", x: 190, y: 240 },
    { id: "controller:a", x: 220, y: 280 },
    { id: "bindings:a", x: 470, y: 280 },
    { id: "bindings:b", x: 670, y: 280 },
    { id: "bindings:start", x: 470, y: 330 },
    { id: "bindings:z", x: 670, y: 330 },
  ];

  it("moves between the controller diagram and binding columns", () => {
    expect(nextNavigationTarget(targets, "controller:a", "right")).toBe("bindings:a");
    expect(nextNavigationTarget(targets, "bindings:a", "left")).toBe("controller:a");
    expect(nextNavigationTarget(targets, "bindings:a", "right")).toBe("bindings:b");
    expect(nextNavigationTarget(targets, "bindings:b", "left")).toBe("bindings:a");
  });

  it("prefers alignment and returns null at an edge or for an unknown cursor", () => {
    expect(nextNavigationTarget(targets, "bindings:b", "down")).toBe("bindings:z");
    expect(nextNavigationTarget(targets, "bindings:start", "up")).toBe("bindings:a");
    expect(nextNavigationTarget(targets, "bindings:z", "down")).toBeNull();
    expect(nextNavigationTarget(targets, "missing", "up")).toBeNull();
    expect(nextNavigationTarget([
      { id: "cursor", x: 100, y: 100 },
      { id: "closer", x: 103, y: 130 },
      { id: "aligned", x: 160, y: 100 },
    ], "cursor", "right")).toBe("aligned");
  });

  it("navigates 2D bounding boxes by direction without crossing axes on single rows", () => {
    expect(isMenuLeft("left")).toBe(true);
    expect(isMenuLeft("stickLeft")).toBe(true);
    expect(isMenuRight("right")).toBe(true);
    expect(isMenuRight("stickRight")).toBe(true);
    expect(menuDirection("up")).toBe("up");
    expect(menuDirection("stickRight")).toBe("right");
    expect(menuDirection("a")).toBeNull();

    // Horizontal dialog button bar: [Confirm] [Cancel]
    const bar: NavigationBox[] = [
      { id: "confirm", left: 100, right: 200, top: 300, bottom: 340 },
      { id: "cancel", left: 220, right: 320, top: 300, bottom: 340 },
    ];
    expect(nextSpatialTarget(bar, "confirm", "right")).toBe("cancel");
    expect(nextSpatialTarget(bar, "cancel", "left")).toBe("confirm");
    expect(nextSpatialTarget(bar, "confirm", "down", { wrapVertical: true })).toBeNull();
    expect(nextSpatialTarget(bar, "confirm", "up", { wrapVertical: true })).toBeNull();

    // Two-column form layout + bottom actions (MatchSetup shape): P1 | P2 | Preview P1 | Preview P2
    const setup: NavigationBox[] = [
      { id: "p1w", left: 40, right: 260, top: 100, bottom: 136 },
      { id: "p1c", left: 40, right: 260, top: 150, bottom: 186 },
      { id: "p2w", left: 280, right: 500, top: 100, bottom: 136 },
      { id: "p2c", left: 280, right: 500, top: 150, bottom: 186 },
      { id: "prev1", left: 530, right: 620, top: 100, bottom: 132 },
      { id: "prev2", left: 630, right: 720, top: 100, bottom: 132 },
      // Rules grid row with checkbox (narrower height) next to select box (same row bottom)
      { id: "pinfall", left: 40, right: 58, top: 310, bottom: 328 },
      { id: "sub", left: 220, right: 238, top: 310, bottom: 328 },
      { id: "countout", left: 400, right: 560, top: 300, bottom: 334 },
      { id: "start", left: 40, right: 200, top: 420, bottom: 456 },
      { id: "back", left: 220, right: 380, top: 420, bottom: 456 },
    ];
    expect(nextSpatialTarget(setup, "p1w", "right")).toBe("p2w");
    expect(nextSpatialTarget(setup, "p2w", "right")).toBe("prev1");
    expect(nextSpatialTarget(setup, "prev1", "right")).toBe("prev2");
    expect(nextSpatialTarget(setup, "prev2", "left")).toBe("prev1");
    expect(nextSpatialTarget(setup, "prev1", "left")).toBe("p2w");
    expect(nextSpatialTarget(setup, "p2w", "down")).toBe("p2c");
    expect(nextSpatialTarget(setup, "pinfall", "right")).toBe("sub");
    expect(nextSpatialTarget(setup, "sub", "right")).toBe("countout");
    expect(nextSpatialTarget(setup, "start", "right")).toBe("back");
    // Edge guard: pressing right on Back stays null rather than jumping up to rules-grid
    expect(nextSpatialTarget(setup, "back", "right")).toBeNull();
    // Vertical wrap brings bottom action up to top-row matching column
    expect(nextSpatialTarget(setup, "back", "down", { wrapVertical: true })).toBe("p2w");
  });
});

it("resolves each controller icon to its bundled SVG", () => {
  const files: Record<ControllerIconKey, string> = {
    dPad: "D-Pad", stick: "Control_Stick", a: "A", b: "B", c: "C",
    l: "L", r: "R", z: "D-Z", start: "Start",
  };
  const icons = loadControllerIcons();
  expect(Object.keys(icons).sort()).toEqual(Object.keys(files).sort());
  for (const key of Object.keys(files) as ControllerIconKey[]) {
    expect(icons[key].alt).not.toBe("");
    expect(icons[key].src).toBeTruthy();
    expect(icons[key].src).toBe(resolveAsset(`assets/ui/textures/controller/ButtonIcon-N64-${files[key]}.svg`));
  }
});

describe("configuration menu components", () => {
  it("renders the shell backdrop and named slots with status feedback", () => {
    const mounted = mount(menu("ConfigScreenShell"), {
      ariaLabel: "Arena Editor", screenClass: "work", toastMessage: "Saved",
    }, {
      stage: () => Vue.h("canvas"),
      header: () => Vue.h("header"),
      default: () => Vue.h("aside"),
      overlay: () => Vue.h("dialog"),
      footer: () => Vue.h("footer"),
    });
    const { root, warnings } = mounted;
    const shell = nodeWithClass(root, "cfg-screen");
    expect(shell.props["aria-label"]).toBe("Arena Editor");
    expect(shell.props.class).toContain("work");
    expect(nodeWithClass(root, "cfg-screen__bg").props.style).toEqual({
      backgroundImage: `url(${resolveAsset("assets/ui/textures/artwork/arena1.png")})`,
    });
    expect(shell.children.filter(node => !node.type.startsWith("#")).map(node => node.type))
      .toEqual(["div", "div", "canvas", "header", "aside", "dialog", "footer", "div"]);
    expect(nodeWithClass(root, "cfg-toast").props.role).toBe("status");
    expect(textOf(nodeWithClass(root, "cfg-toast"))).toBe("Saved");
    expect(warnings).toEqual([]);
    mounted.unmount();
  });

  it("renders breadcrumb levels and emits Back", () => {
    const back = vi.fn();
    const { root, warnings, unmount } = mount(menu("ConfigBreadcrumbHeader"), {
      top: "ARENA OPTIONS", second: "Draft", third: "Stage", secondClass: "panel__title",
      backLabel: "Discard draft", backActive: true, onBack: back,
    });
    expect(textOf(nodeWithClass(root, "cfg-crumb--lime"))).toBe("ARENA OPTIONS");
    expect(textOf(nodeWithClass(root, "panel__title"))).toBe("Draft");
    expect(textOf(nodeWithClass(root, "cfg-crumb--white"))).toBe("Stage");
    const button = nodeWithClass(root, "game-bar--back");
    expect(button.type).toBe("button");
    expect(button.props.class).toContain("game-bar--active");
    expect(squash(textOf(button))).toBe("Discard draft");
    click(button);
    expect(back).toHaveBeenCalledOnce();
    expect(warnings).toEqual([]);
    unmount();
  });

  it("supports native buttons and bars that wrap form controls", () => {
    const mounted = mount(menu("ConfigMenuBar"), {
      as: "div", variant: "param", active: true, typing: true, danger: true, accentLeft: true, gapBefore: true,
    }, { default: () => Vue.h("input", { "aria-label": "Name" }) });
    const bar = nodeWithClass(mounted.root, "game-bar");
    expect(bar.type).toBe("div");
    for (const suffix of ["param", "active", "typing", "danger", "create", "gap-before"]) {
      expect(bar.props.class).toContain(`game-bar--${suffix}`);
    }
    expect(findAll(bar, node => node.type === "input")).toHaveLength(1);
    expect(mounted.warnings).toEqual([]);
    mounted.unmount();
  });

  it("renders a slider value and emits increments and direct changes", () => {
    const step = vi.fn(), change = vi.fn(), hover = vi.fn();
    const { root, warnings, unmount } = mount(menu("ConfigParamSlider"), {
      label: "Offense", ariaLabel: "Offense rating", value: 3, active: true, onStep: step, onChange: change, onHover: hover,
    });
    const input = nodeWithClass(root, "cfg-param-slider__input");
    expect(input.props).toMatchObject({ "aria-label": "Offense rating", min: 1, max: 5, value: 3 });
    expect(nodeWithClass(root, "cfg-param-slider__knob").props.style).toEqual({ left: "50%" });
    click(nodeWithClass(root, "cfg-param-slider__bar"));
    expect(step).toHaveBeenCalledWith(1);
    (input.props.onInput as (event: unknown) => void)({ target: { value: "5" } });
    expect(change).toHaveBeenCalledWith(5);
    (nodeWithClass(root, "cfg-param-slider__track-wrap").props.onPointerdown as () => void)();
    expect(hover).toHaveBeenCalledOnce();
    expect(warnings).toEqual([]);
    unmount();
  });

  it("clamps segmented meter fill", async () => {
    const mounted = mount(menu("ConfigParamMeter"), { value: 10, max: 8, active: true });
    const fill = nodeWithClass(mounted.root, "cfg-meter__fill");
    expect(fill.props.style).toEqual({ width: "100%" });
    mounted.props.value = -1;
    await Vue.nextTick();
    expect(fill.props.style).toEqual({ width: "0%" });
    expect(mounted.warnings).toEqual([]);
    mounted.unmount();
  });

  it("mounts the preview stage with the grid, loading feedback and HUD", async () => {
    const mounted = mount(menu("ConfigPreviewBooth"), {
      layout: "framed-rail", loading: true, loadingLabel: "Rendering…", centerX: 650,
    }, {
      default: () => Vue.h("canvas", { class: "stage-canvas" }),
      "hud-bottom": () => Vue.h("span", "Custom"),
      "hud-top-left": () => Vue.h("span", "Camera"),
    });
    expect(nodeWithClass(mounted.root, "stage-host--framed-rail")).toBeDefined();
    expect(nodeWithClass(mounted.root, "purple-booth").type).toBe("svg");
    expect(nodeWithClass(mounted.root, "stage-canvas").type).toBe("canvas");
    expect(squash(textOf(nodeWithClass(mounted.root, "stage-loading")))).toBe("Rendering…");
    expect(textOf(nodeWithClass(mounted.root, "booth-hud--bottom"))).toBe("Custom");
    expect(textOf(nodeWithClass(mounted.root, "booth-hud--top-left"))).toBe("Camera");
    mounted.props.layout = "fullscreen";
    await Vue.nextTick();
    expect(nodeWithClass(mounted.root, "stage-host--fullscreen")).toBeDefined();
    expect(nodeWithClass(mounted.root, "stage-canvas").type).toBe("canvas");
    expect(mounted.warnings).toEqual([]);
    mounted.unmount();
  });

  it("renders a picker with global cursor indices and emits the chosen item", () => {
    const choose = vi.fn(), close = vi.fn();
    const { root, warnings, unmount } = mount(menu("ConfigQuickPicker"), {
      title: "Colour", windowItems: [{ value: 1, label: "Purple", colour: "#c8f" }, { value: 2, label: "Blue", colour: "#47f" }],
      totalCount: 12, offset: 8, cursor: 9, currentValue: 1, isColour: true, onChoose: choose, onClose: close,
    });
    const picker = nodeWithClass(root, "picker-backdrop");
    expect(picker.props).toMatchObject({ role: "dialog", "aria-modal": "true", "aria-label": "Colour" });
    expect(textOf(nodeWithClass(root, "picker-cell--current"))).toBe("Purple");
    click(nodeWithClass(root, "picker-cell--active"));
    click(picker);
    expect(choose).toHaveBeenCalledWith(9);
    expect(close).toHaveBeenCalledOnce();
    expect(warnings).toEqual([]);
    unmount();
  });

  it("renders a controller legend with one or more bundled icons per hint", () => {
    const { root, warnings, unmount } = mount(menu("ConfigControllerBar"), {
      hints: [{ icons: ["l", "r"], label: "Page" }, { icons: ["b"], label: "Back" }],
    });
    const bar = nodeWithClass(root, "controller-bar");
    expect(squash(textOf(bar))).toBe("Page Back");
    expect(findAll(bar, node => node.type === "img").map(node => [node.props.alt, node.props.src]))
      .toEqual(["l", "r", "b"].map(key => {
        const { alt, src } = loadControllerIcons()[key as ControllerIconKey];
        return [alt, src];
      }));
    expect(warnings).toEqual([]);
    unmount();
  });
});
