<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/App.vue -->
<template>
  <div v-if="!saves.status.ready" class="session-screen" role="status">Loading local save…</div>
  <ExitSession v-else-if="exitOpen" @cancel="exitOpen = false" @exit="exitOpen = false; ended = true" />
  <div v-else-if="ended" class="session-screen"><h1>Session ended</h1><button @click="ended = false">Return to Main Menu</button></div>
  <CombatSandbox v-else-if="development && combatOpen" @back="combatOpen = false" />
  <MatchDevTool v-else-if="development && matchOpen" @exit="closeMatch" />
  <HfsmEditor v-else-if="development && hfsmOpen" @back="closeHfsm" />
  <div v-else-if="screenFailure" ref="failurePanel" class="session-screen screen-failure" role="alertdialog" aria-modal="true"
    aria-labelledby="screen-failure-title" aria-describedby="screen-failure-message">
    <h1 id="screen-failure-title">{{ screenFailure === 'match' ? 'Match unavailable' : 'Match Setup unavailable' }}</h1>
    <p id="screen-failure-message">
      {{ screenFailure === 'match' ? 'The match screen could not be loaded.' : 'Match Setup could not be loaded.' }}
      Check your connection, then retry.
    </p>
    <div class="screen-failure__actions">
      <button type="button" @click="retryScreen">Retry</button>
      <button v-if="screenFailure === 'match'" type="button" @click="returnToSetup">Return to Setup</button>
      <button type="button" @click="goToMainMenu">Main Menu</button>
    </div>
  </div>
  <component :is="matchSetupView" v-else-if="screen === 'setup' && singlesOrigin" :origin="singlesOrigin"
    :initial-draft="singlesDraft" @back="closeSetup" @start="startMatch" />
  <component :is="productionMatchView" v-else-if="screen === 'match' && singlesDraft" :draft="singlesDraft"
    @setup="returnToSetup" @main-menu="goToMainMenu" />
  <template v-else>
    <MainMenu :initial-route="menuRoute" @exit="exitOpen = true" @open-match-dev-tool="development && (matchOpen = true)"
      @open-singles="openSingles" />
    <div v-if="development" class="dev-shortcuts">
      <button class="combat-shortcut" @click="hfsmOpen = true">HFSM editor</button>
      <button class="combat-shortcut" @click="combatOpen = true">Combat sandbox</button>
    </div>
  </template>
  <div v-if="saves.status.ready && (saves.status.mode === 'temporary' || saves.status.error)" class="storage-status" role="status">
    {{ saves.status.mode === 'temporary' ? 'Temporary session — download a backup from Options → Save Data before leaving.' : 'Local save needs attention — open Options → Save Data to retry or export.' }}
  </div>
</template>

<script lang="ts">
import { defineAsyncComponent, defineComponent, h, markRaw, type Component } from "vue";
import { inputRouter, type RoutedMenuInput } from "@/game/InputRouter";
import { menuDirection } from "@/game/VirtualController";
import { nextSpatialElement } from "./spatialNavigation";
import MainMenu, { type MenuReturnRoute } from "./MainMenu.vue";
import ExitSession from "./ExitSession.vue";
import SceneLoading from "./SceneLoading.vue";
import { saves, startSaves } from "@/data/save/runtime";
import type { SinglesOrigin, SinglesSetupDraft } from "./combat/singlesSetup";

type AppScreen = "menu" | "setup" | "match";
type LazyScreen = "setup" | "match";

/** Where Setup Back returns: the originating submenu with its entry focused. */
const SINGLES_RETURN: Readonly<Record<SinglesOrigin, MenuReturnRoute>> = Object.freeze({
  exhibition: Object.freeze({ page: "multiPlay", itemId: "exhibition" }),
  single_play: Object.freeze({ page: "singlePlay", itemId: "single_match" }),
});

/**
 * Setup and the production match load on demand (MODE-D10): neither the
 * roster, the match runtime nor Babylon enters the menu's entry graph. A
 * failed chunk load is reported to `onFailure`, which shows the recovery
 * screen; a retry builds a fresh loader so the import is attempted again.
 */
const SCREEN_LOADERS: Readonly<Record<LazyScreen, () => Promise<{ default: Component }>>> = Object.freeze({
  setup: () => import("./MatchSetup.vue"),
  match: () => import("./ProductionMatch.vue"),
});

function lazyScreen(screen: LazyScreen, onFailure: (screen: LazyScreen, error: Error) => void): Component {
  return markRaw(defineAsyncComponent<Component>({
    loader: SCREEN_LOADERS[screen],
    loadingComponent: () => h(SceneLoading, { background: screen === "setup" ? "#0b0e14" : "#0d0e13" }),
    delay: 0,
    onError(error, _retry, fail) {
      onFailure(screen, error);
      fail();
    },
  }));
}

export default defineComponent({
  name: "App",
  components: {
    MainMenu, ExitSession,
    // Development tools are compiled out of production builds entirely (MODE-D10).
    ...(import.meta.env.DEV ? {
      CombatSandbox: defineAsyncComponent(() => import("./CombatSandbox.vue")),
      MatchDevTool: defineAsyncComponent(() => import("./MatchDevTool.vue")),
      HfsmEditor: defineAsyncComponent(() => import("./HfsmEditor.vue")),
    } : {}),
  },
  data() {
    const params = new URLSearchParams(window.location.search);
    const combat = import.meta.env.DEV && params.get("combat") === "1";
    const match = import.meta.env.DEV && !combat && params.get("match") === "1";
    const hfsm = import.meta.env.DEV && !combat && !match && params.get("hfsm") === "1";
    return {
      saves: markRaw(saves),
      exitOpen: false,
      ended: false,
      development: import.meta.env.DEV,
      combatOpen: combat,
      matchOpen: match,
      hfsmOpen: hfsm,
      screen: "menu" as AppScreen,
      singlesOrigin: null as SinglesOrigin | null,
      /** The draft of the last launch attempt; Setup reopens with it and the match plays it. */
      singlesDraft: null as SinglesSetupDraft | null,
      menuRoute: null as MenuReturnRoute | null,
      screenFailure: null as LazyScreen | null,
      matchSetupView: null as Component | null,
      productionMatchView: null as Component | null,
      stopFailureInput: null as (() => void) | null,
      failureErrors: markRaw(new WeakSet<object>()),
    };
  },
  watch: {
    screenFailure(failure: LazyScreen | null) {
      this.stopFailureInput?.();
      this.stopFailureInput = null;
      if (!failure) return;
      this.stopFailureInput = inputRouter.openMenu(this.onFailureInput);
      void this.$nextTick(() => this.failureButtons()[0]?.focus());
    },
  },
  created() {
    this.matchSetupView = lazyScreen("setup", this.screenFailed);
    this.productionMatchView = lazyScreen("match", this.screenFailed);
    // Save startup is intentionally asynchronous. The template shows a
    // loading screen until the coordinator has either opened IndexedDB or
    // created a safe temporary workspace.
    void startSaves();
  },
  mounted() { inputRouter.start(); },
  beforeUnmount() {
    this.stopFailureInput?.();
    inputRouter.dispose();
  },
  errorCaptured(error: unknown) {
    // A lazy screen's load failure is already shown as the recovery screen.
    if (error && typeof error === "object" && this.failureErrors.has(error)) return false;
    return undefined;
  },
  methods: {
    closeMatch() {
      this.matchOpen = false;
      const url = new URL(window.location.href);
      if (url.searchParams.has("match", "1")) {
        url.searchParams.delete("match", "1");
        window.history.replaceState(window.history.state, "", url);
      }
    },
    closeHfsm() {
      this.hfsmOpen = false;
      const url = new URL(window.location.href);
      if (url.searchParams.has("hfsm", "1")) {
        url.searchParams.delete("hfsm", "1");
        window.history.replaceState(window.history.state, "", url);
      }
    },
    showMenu(route: MenuReturnRoute | null) {
      this.screen = "menu";
      this.menuRoute = route;
      // MainMenu reads the route once while mounting; later remounts (e.g. after Exit is cancelled) start at the root.
      if (route) void this.$nextTick(() => { if (this.menuRoute === route) this.menuRoute = null; });
    },
    openSingles(origin: SinglesOrigin) {
      this.singlesOrigin = origin;
      this.singlesDraft = null;
      this.screenFailure = null;
      this.screen = "setup";
    },
    closeSetup() {
      const origin = this.singlesOrigin;
      this.singlesDraft = null;
      this.singlesOrigin = null;
      this.showMenu(origin ? SINGLES_RETURN[origin] : null);
    },
    startMatch(draft: SinglesSetupDraft) {
      this.singlesDraft = markRaw(draft);
      this.screen = "match";
    },
    returnToSetup() {
      this.screenFailure = null;
      this.screen = this.singlesOrigin ? "setup" : "menu";
    },
    goToMainMenu() {
      this.screenFailure = null;
      this.singlesDraft = null;
      this.singlesOrigin = null;
      this.showMenu(null);
    },
    screenFailed(screen: LazyScreen, error: Error) {
      this.failureErrors.add(error);
      if (this.screen === screen) this.screenFailure = screen;
    },
    retryScreen() {
      const failure = this.screenFailure;
      if (failure === "setup") this.matchSetupView = lazyScreen("setup", this.screenFailed);
      if (failure === "match") this.productionMatchView = lazyScreen("match", this.screenFailed);
      this.screenFailure = null;
    },
    failureButtons(): HTMLButtonElement[] {
      const panel = this.$refs.failurePanel as HTMLElement | undefined;
      return [...(panel?.querySelectorAll<HTMLButtonElement>("button") ?? [])];
    },
    onFailureInput({ input }: RoutedMenuInput): boolean {
      const buttons = this.failureButtons();
      if (!buttons.length) return false;
      const active = document.activeElement instanceof HTMLButtonElement ? document.activeElement : null;
      const dir = menuDirection(input);
      if (dir) {
        nextSpatialElement(buttons, active, dir, { wrapVertical: true })?.focus();
      } else if (input === "a") {
        (active && buttons.includes(active) ? active : buttons[0]).click();
      } else if (input === "b") {
        if (this.screenFailure === "match" && this.singlesOrigin) this.returnToSetup();
        else this.goToMainMenu();
      } else {
        return false;
      }
      return true;
    },
  },
});
</script>

<style>
.session-screen { position: absolute; inset: 0; display: grid; place-content: center; gap: 1rem; text-align: center; background: #0b0e14; color: #f2f5f8; }
.session-screen button { background: #202938; color: inherit; font: inherit; padding: .7rem; border: 1px solid #e4c28f; cursor: pointer; }
.session-screen button:focus-visible { outline: 2px solid #ffc184; outline-offset: 2px; }
.screen-failure { padding: 1rem; }
.screen-failure h1 { margin: 0; }
.screen-failure p { margin: 0; max-width: 32rem; }
.screen-failure__actions { display: flex; flex-wrap: wrap; justify-content: center; gap: .6rem; }
.storage-status { position: fixed; top: 0; left: 0; right: 0; z-index: 100; padding: .35rem .75rem; background: #503421; color: #fff1dd; text-align: center; font-size: .85rem; pointer-events: none; }
.production-match ~ .storage-status { top: auto; bottom: 0; }
.dev-shortcuts {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  z-index: 20;
  display: flex;
  gap: .5rem;
}
.combat-shortcut {
  border: 1px solid #685637;
  border-radius: .35rem;
  background: #171d27;
  color: #e4c28f;
  padding: .55rem .8rem;
  cursor: pointer;
}
html,
body,
#app {
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  overflow: hidden;
  font-family: var(--vpg-font-body);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
</style>
