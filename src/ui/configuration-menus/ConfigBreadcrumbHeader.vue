<!--
  Three-tier console breadcrumb header (neon lime -> electric blue -> white)
  paired with a D-Pad-reachable top-right BACK bar.
-->
<template>
  <header class="cfg-header">
    <div class="cfg-breadcrumbs">
      <h1 class="cfg-crumb cfg-crumb--lime" :class="{ 'cfg-crumb--root': rootScale }">{{ top }}</h1>
      <h2 v-if="second" class="cfg-crumb cfg-crumb--blue" :class="secondClass">{{ second }}</h2>
      <h3 v-if="third" class="cfg-crumb cfg-crumb--white">{{ third }}</h3>
    </div>

    <ConfigMenuBar
      v-if="showBack"
      variant="back"
      :active="backActive"
      :disabled="backDisabled"
      data-nav-back
      @mouseenter="$emit('backHover')"
      @click="$emit('back')"
    >
      {{ backLabel }}
    </ConfigMenuBar>
  </header>
</template>

<script setup lang="ts">
import ConfigMenuBar from "./ConfigMenuBar.vue";

withDefaults(
  defineProps<{
    top: string;
    second?: string;
    secondClass?: string;
    third?: string;
    /** Enlarges the top lime breadcrumb on root / hub screens (e.g. Character Options). */
    rootScale?: boolean;
    showBack?: boolean;
    backActive?: boolean;
    backDisabled?: boolean;
    backLabel?: string;
  }>(),
  {
    second: "",
    secondClass: "",
    third: "",
    rootScale: false,
    showBack: true,
    backActive: false,
    backDisabled: false,
    backLabel: "BACK",
  },
);

defineEmits<{
  back: [];
  backHover: [];
}>();
</script>

<style scoped>
.cfg-header {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 1.25rem 2.2rem 0;
  z-index: 12;
  pointer-events: none;
}

.cfg-breadcrumbs {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  min-width: 0;
}

.cfg-crumb {
  margin: 0;
  font-family: var(--vpg-font-cfg-display);
  font-weight: 400;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  line-height: 1.02;
  -webkit-font-smoothing: none;
  text-shadow: 2px 2px 0 rgba(5, 8, 18, 0.92), 0 0 14px rgba(0, 0, 0, 0.65);
}

.cfg-crumb--lime {
  font-size: clamp(1.25rem, 2.5vw, 2rem);
  color: var(--vpg-cfg-crumb-primary);
}

.cfg-crumb--root {
  font-size: clamp(1.65rem, 3.3vw, 2.65rem);
}

.cfg-crumb--blue {
  margin-left: 0.85rem;
  font-size: clamp(1.55rem, 3.2vw, 2.55rem);
  color: var(--vpg-cfg-crumb-secondary);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.cfg-crumb--white {
  font-size: clamp(1.1rem, 2vw, 1.55rem);
  color: var(--vpg-cfg-crumb-tertiary);
}

@media (max-width: 760px) {
  .cfg-header {
    padding: 0.85rem 1rem 0;
  }

  .cfg-header :deep(.game-bar--back) {
    margin: 0;
    min-width: 0;
    padding-inline: 0.65rem;
  }
}

@media (max-width: 440px) {
  .cfg-crumb--blue {
    margin-left: 0.45rem;
    font-size: 1.35rem;
    white-space: normal;
    overflow-wrap: break-word;
  }

  .cfg-header :deep(.game-bar--back) {
    font-size: 0.85rem;
    letter-spacing: 0.04em;
  }
}
</style>
