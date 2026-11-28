<!-- Vue presentation module. Teaching focus: how reactive screen state calls domain stores and presents results without owning gameplay rules. File: src/ui/App.vue -->
<template>
  <div v-if="!saves.status.ready" class="session-screen" role="status">Loading local save…</div>
  <ExitSession v-else-if="exitOpen" @cancel="exitOpen = false" @exit="exitOpen = false; ended = true" />
  <div v-else-if="ended" class="session-screen"><h1>Session ended</h1><button @click="ended = false">Return to Main Menu</button></div>
  <CombatSandbox v-else-if="combatOpen" @back="combatOpen = false" />
  <MatchDevTool v-else-if="development && matchOpen" @exit="closeMatch" />
  <template v-else>
    <MainMenu @exit="exitOpen = true" @open-match-dev-tool="development && (matchOpen = true)" />
    <button v-if="development" class="combat-shortcut" @click="combatOpen = true">Combat sandbox</button>
  </template>
  <div v-if="saves.status.ready && (saves.status.mode === 'temporary' || saves.status.error)" class="storage-status" role="status">
    {{ saves.status.mode === 'temporary' ? 'Temporary session — download a backup from Options → Save Data before leaving.' : 'Local save needs attention — open Options → Save Data to retry or export.' }}
  </div>
</template>

<script lang="ts">
import { defineAsyncComponent, defineComponent, markRaw } from "vue";
import { inputRouter } from "@/game/InputRouter";
import MainMenu from "./MainMenu.vue";
import ExitSession from "./ExitSession.vue";
import { saves, startSaves } from "@/data/save/runtime";

export default defineComponent({
  name: "App",
  components: {
    MainMenu, ExitSession,
    CombatSandbox: defineAsyncComponent(() => import("./CombatSandbox.vue")),
    ...(import.meta.env.DEV ? { MatchDevTool: defineAsyncComponent(() => import("./MatchDevTool.vue")) } : {}),
  },
  data() {
    const params = new URLSearchParams(window.location.search);
    const combat = import.meta.env.DEV && params.get("combat") === "1";
    return {
      saves: markRaw(saves),
      exitOpen: false,
      ended: false,
      development: import.meta.env.DEV,
      combatOpen: combat,
      matchOpen: import.meta.env.DEV && !combat && params.get("match") === "1",
    };
  },
  mounted() { inputRouter.start(); },
  beforeUnmount() { inputRouter.dispose(); },
  methods: {
    closeMatch() {
      this.matchOpen = false;
      const url = new URL(window.location.href);
      if (url.searchParams.has("match", "1")) {
        url.searchParams.delete("match", "1");
        window.history.replaceState(window.history.state, "", url);
      }
    },
  },
  created() {
    // Save startup is intentionally asynchronous. The template shows a
    // loading screen until the coordinator has either opened IndexedDB or
    // created a safe temporary workspace.
    void startSaves();
  },
});
</script>

<style>
.session-screen { position: absolute; inset: 0; display: grid; place-content: center; gap: 1rem; text-align: center; background: #0b0e14; color: #f2f5f8; }
.session-screen button { background: #202938; color: inherit; font: inherit; padding: .7rem; border: 1px solid #e4c28f; cursor: pointer; }
.storage-status { position: fixed; top: 0; left: 0; right: 0; z-index: 100; padding: .35rem .75rem; background: #503421; color: #fff1dd; text-align: center; font-size: .85rem; pointer-events: none; }
.combat-shortcut {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  z-index: 20;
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
