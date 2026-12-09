<!--
  Game-style, D-Pad-navigable 19-bone AKI Character Creator / Editor for Virtual Pro Grappler V2.
  Composed from the Configuration Menus UI kit (`src/ui/configuration-menus/`),
  rendering onto the native 19-bone AKI skeleton with Form L animations and
  persisting directly into IndexedDB (`SaveCoordinator` Workspace v5 / S4).
-->
<template>
  <ConfigScreenShell
    aria-label="Character Editor"
    :screen-class="`caw-screen--${screen}`"
    :toast-message="toastMessage"
    :toast-error="toastError"
    @pointermove="ignoreHover = false"
  >
    <!-- Boot error fallback -->
    <div v-if="bootError" class="caw-error" role="alert">
      <h2>Character Editor could not start</h2>
      <p>{{ bootError }}</p>
      <ConfigMenuBar active @click="exitEditor">BACK TO MENU</ConfigMenuBar>
    </div>

    <template v-else>
      <!-- Persistent 3D Stage Host (repositions seamlessly across screens with zero WebGL reset) -->
      <ConfigPreviewBooth
        :layout="boothLayout"
        :center-x="boothCenterX"
        :loading="!stageReady"
        :loading-label="building ? 'ASSEMBLING AKI RIG…' : 'LOADING…'"
      >
        <canvas
          ref="stageCanvas"
          class="stage-canvas"
          :data-active="stageReady"
          aria-label="3D 19-bone AKI wrestler preview"
        />

        <template #hud-bottom>
          <span class="booth-pill" :data-rig-bones="rigDiagnostics?.totalBones ?? 19">
            AKI RIG &middot; {{ rigDiagnostics?.totalBones ?? 19 }} BONES
          </span>
          <span v-if="currentState" class="booth-pill booth-pill--name" data-wrestler-title>
            {{ currentState.displayName }}
          </span>
          <span class="booth-pill">
            C{{ costumeIndex + 1 }}/{{ currentState?.costumes.length ?? 4 }}<template v-if="entranceMode"> &middot; ENTR</template>
          </span>
          <span v-if="facts" class="booth-pill booth-pill--dim" data-model-facts>
            {{ facts.meshes }}M &middot; {{ facts.faces }}T &middot; {{ facts.bones }} AKI BONES
          </span>
        </template>

        <template v-if="playback.loadingClip || screen === 'moves' || screen === 'movesDetail'" #hud-top-left>
          <span class="booth-pill" data-move-preview-pill>
            {{ playback.loadingClip ? "LOADING ANIMATION…" : activeMovePreviewLabel }}
          </span>
        </template>
      </ConfigPreviewBooth>

      <!-- Top-left Retro Breadcrumb Header + D-Pad-reachable top-right BACK bar -->
      <ConfigBreadcrumbHeader
        :top="topBreadcrumb"
        :second="secondBreadcrumb"
        :third="thirdBreadcrumb"
        :root-scale="screen === 'roster' || screen === 'options'"
        :back-active="isBackFocused"
        @back="handleBackAction"
        @back-hover="focusBackByMouse"
      />

      <!-- ========================================================= SCREEN 0: ROSTER SELECT -->
      <section v-if="screen === 'roster'" class="layer-split-left" aria-label="Select Wrestler">
        <div class="roster-toolbar">
          <label class="retro-search">
            <input
              ref="rosterSearchInput"
              v-model="rosterSearch"
              type="search"
              class="retro-search__input"
              placeholder="SEARCH ROSTER (/)"
              aria-label="Search wrestlers"
              autocomplete="off"
              spellcheck="false"
              @focus="typing = true"
              @blur="typing = false"
              @keydown.escape.prevent.stop="rosterSearchInput?.blur()"
              @keydown.enter.prevent.stop="rosterSearchInput?.blur()"
            />
          </label>
          <span class="roster-count">{{ rosterItems.length - 1 }} WRESTLERS</span>
        </div>

        <div ref="rosterListEl" class="menu-stack menu-stack--scroll" role="listbox" aria-label="Wrestlers">
          <ConfigMenuBar
            v-for="(item, idx) in rosterItems"
            :key="item.key"
            variant="roster"
            role="option"
            :active="!rosterFocusBack && rosterCursor === idx"
            :accent-left="item.kind === 'create'"
            :aria-selected="!rosterFocusBack && rosterCursor === idx"
            :data-wrestler-id="item.kind === 'wrestler' ? item.summary.id : undefined"
            :data-create-wrestler="item.kind === 'create' ? 'true' : undefined"
            @mouseenter="hoverRoster(idx)"
            @click="activateRoster(idx)"
          >
            <span class="game-bar__label">{{ item.label }}</span>
            <span v-if="item.badge" class="bar-tag" :class="`bar-tag--${item.badge.toLowerCase()}`">{{ item.badge }}</span>
            <span v-else-if="item.slot" class="bar-slot">{{ String(item.slot).padStart(2, "0") }}</span>
          </ConfigMenuBar>
        </div>
      </section>

      <!-- ========================================================= SCREEN 1: CHARACTER OPTIONS -->
      <section v-else-if="screen === 'options'" class="layer-split-left layer-split-left--center" aria-label="Character Options">
        <div v-if="currentState" class="options-meta">
          <span class="options-meta__name">{{ currentState.displayName }}</span>
          <span class="options-meta__sub">
            {{ heightText(currentState.combatProfile.heightRaw) }} &middot; {{ currentState.combatProfile.weightLb }} LB ({{ weightClassLabel(currentState.combatProfile.weightLb).toUpperCase() }})
            <span v-if="currentIsCustom" class="bar-tag bar-tag--custom">CUSTOM</span>
            <span v-else-if="currentIsEdited" class="bar-tag bar-tag--edited">EDITED</span>
          </span>
        </div>

        <nav class="menu-stack menu-stack--options" aria-label="Character options menu">
          <ConfigMenuBar
            v-for="(item, idx) in CHARACTER_OPTIONS_ITEMS"
            :key="item.id"
            variant="option"
            :active="!optionsFocusBack && optionsCursor === idx"
            :data-option-id="item.id"
            @mouseenter="hoverOptions(idx)"
            @click="openOptionScreen(item.id)"
          >
            {{ item.label }}
          </ConfigMenuBar>
        </nav>
      </section>

      <!-- ========================================================= SCREEN 2: APPEARANCE HUB -->
      <section v-else-if="screen === 'appearance'" class="layer-appearance" aria-label="Appearance categories">
        <nav class="app-col app-col--left" aria-label="Body and attire categories">
          <ConfigMenuBar
            v-for="(cat, idx) in APPEARANCE_LEFT_CATEGORIES"
            :key="cat.id"
            variant="category"
            :active="appearanceFocus.zone === 'left' && appearanceFocus.index === idx"
            :data-appearance-cat="cat.id"
            @mouseenter="hoverAppearance('left', idx)"
            @click="openAppearanceCategory(cat)"
          >
            {{ cat.label }}
          </ConfigMenuBar>
        </nav>

        <nav class="app-col app-col--right" aria-label="Gear and entrance categories">
          <ConfigMenuBar
            v-for="(cat, idx) in APPEARANCE_RIGHT_CATEGORIES"
            :key="cat.id"
            variant="category"
            :active="appearanceFocus.zone === 'right' && appearanceFocus.index === idx"
            :gap-before="cat.gapBefore"
            :data-appearance-cat="cat.id"
            @mouseenter="hoverAppearance('right', idx)"
            @click="openAppearanceCategory(cat)"
          >
            {{ cat.label }}
          </ConfigMenuBar>
        </nav>
      </section>

      <!-- ========================================================= SCREEN 2B: APPEARANCE DETAIL -->
      <section v-else-if="screen === 'appearanceDetail' && activeCategory" class="layer-left-rail" aria-label="Edit appearance category">
        <div class="menu-stack menu-stack--rail">
          <ConfigMenuBar
            v-for="(row, idx) in detailRows"
            :key="row.key"
            as="div"
            variant="value"
            :active="!detailFocusBack && detailCursor === idx"
            :data-field-row="row.key"
            @mouseenter="hoverDetail(idx)"
            @click="activateDetailRow(idx)"
          >
            <span class="game-bar__k">{{ row.label }}</span>
            <span class="game-bar__v">
              <span
                v-if="row.swatch"
                class="mini-swatch"
                :class="{ 'mini-swatch--default': row.swatch.fallback }"
                :style="{ backgroundColor: row.swatch.colour ?? 'transparent' }"
              />
              <button
                v-if="row.adjustable"
                type="button"
                class="arrow-btn"
                :aria-label="`Previous ${row.label}`"
                @click.stop="adjustDetailRow(idx, -1)"
              >&#9664;</button>
              <span class="val-text">{{ row.display }}</span>
              <button
                v-if="row.adjustable"
                type="button"
                class="arrow-btn"
                :aria-label="`Next ${row.label}`"
                @click.stop="adjustDetailRow(idx, 1)"
              >&#9654;</button>
            </span>
          </ConfigMenuBar>
        </div>

        <p v-if="recipe?.notes.length" class="retro-note">
          {{ recipe.notes.join(" · ") }}
        </p>
      </section>

      <!-- ========================================================= SCREEN 3: MOVES CATEGORIES (OPTION 2 FULL SLOT EDITOR) -->
      <section v-else-if="screen === 'moves' && currentState" class="layer-left-rail" aria-label="Combat moveset categories">
        <div class="moves-counter">
          <span>{{ overrideCount }} OVERRIDE{{ overrideCount === 1 ? "" : "S" }}</span>
          <span>157 COMBAT SLOTS</span>
        </div>
        <nav class="menu-stack menu-stack--moves menu-stack--scroll" aria-label="Moveset categories">
          <ConfigMenuBar
            as="div"
            variant="value"
            :active="!movesFocusBack && movesCursor === 0"
            data-move-cat="donor"
            @mouseenter="hoverMovesRow(0)"
            @click="activateMovesRow(0)"
          >
            <span class="game-bar__k">DONOR MOVESET</span>
            <span class="game-bar__v">
              <button type="button" class="arrow-btn" aria-label="Previous donor moveset" @click.stop="stepDonor(-1)">&#9664;</button>
              <span class="val-text">{{ donorDisplayName }}</span>
              <button type="button" class="arrow-btn" aria-label="Next donor moveset" @click.stop="stepDonor(1)">&#9654;</button>
            </span>
          </ConfigMenuBar>

          <ConfigMenuBar
            v-for="(cat, idx) in MOVE_SLOT_CATEGORIES"
            :key="cat.id"
            variant="category"
            :active="!movesFocusBack && movesCursor === idx + 1"
            :data-move-cat="cat.id"
            @mouseenter="hoverMovesRow(idx + 1)"
            @click="activateMovesRow(idx + 1)"
          >
            <span class="game-bar__label">{{ cat.label }}</span>
            <span v-if="categoryOverrideCount(cat.id)" class="bar-tag bar-tag--edited">
              {{ categoryOverrideCount(cat.id) }}/{{ cat.slots.length }}
            </span>
            <span v-else class="bar-slot">{{ cat.slots.length }}</span>
          </ConfigMenuBar>
        </nav>
      </section>

      <!-- ========================================================= SCREEN 3B: MOVES SLOT EDITOR -->
      <section v-else-if="screen === 'movesDetail' && activeMoveCategory" class="layer-left-rail" aria-label="Move slot assignments">
        <div class="moves-counter">
          <span>{{ categorySlotRows.length ? `${moveSlotCursor + 1} / ${categorySlotRows.length}` : "0 SLOTS" }}</span>
          <span>◀▶ CHANGE &middot; A PICK &middot; START REPLAY</span>
        </div>
        <div class="menu-stack menu-stack--scroll menu-stack--moves-detail" role="listbox" aria-label="Category move slots">
          <ConfigMenuBar
            v-for="row in visibleMoveSlots"
            :key="row.slot"
            as="div"
            variant="value"
            role="option"
            :active="!movesDetailFocusBack && moveSlotCursor === row.index"
            :aria-selected="!movesDetailFocusBack && moveSlotCursor === row.index"
            :data-move-slot="row.slot"
            @mouseenter="hoverMoveSlot(row.index)"
            @click="openMoveSlotPicker(row.index)"
          >
            <span class="game-bar__k move-slot__k">
              <span>{{ row.label }}</span>
              <span v-if="row.overridden" class="bar-tag bar-tag--edited">EDITED</span>
              <span v-else-if="row.requiresSpecial" class="bar-tag bar-tag--new">SP</span>
            </span>
            <span class="game-bar__v">
              <button
                type="button"
                class="arrow-btn"
                :aria-label="`Previous move for ${row.label}`"
                @click.stop="stepMoveSlot(row.index, -1)"
              >&#9664;</button>
              <span class="val-text">{{ row.name }}</span>
              <button
                type="button"
                class="arrow-btn"
                :aria-label="`Next move for ${row.label}`"
                @click.stop="stepMoveSlot(row.index, 1)"
              >&#9654;</button>
            </span>
          </ConfigMenuBar>
        </div>
      </section>

      <!-- ========================================================= SCREEN 4: PROFILE -->
      <section v-else-if="screen === 'profile' && currentState" class="layer-left-rail" aria-label="Wrestler profile">
        <div class="menu-stack menu-stack--rail menu-stack--scroll">
          <ConfigMenuBar
            v-for="(row, idx) in profileRows"
            :key="row.key"
            as="div"
            variant="value"
            :active="!profileFocusBack && profileCursor === idx"
            :typing="editingTextKey === row.key"
            :danger="row.danger"
            :data-profile-row="row.key"
            @mouseenter="hoverProfile(idx)"
            @click="activateProfileRow(idx)"
          >
            <span class="game-bar__k">{{ row.label }}</span>
            <span class="game-bar__v">
              <input
                v-if="row.textField && editingTextKey === row.key"
                ref="inlineTextInput"
                v-model="inlineTextValue"
                type="text"
                class="inline-text"
                :maxlength="row.textField === 'shortName' ? 16 : 40"
                :aria-label="row.label"
                autocomplete="off"
                spellcheck="false"
                @keydown.enter.prevent.stop="commitInlineText"
                @keydown.escape.prevent.stop="cancelInlineText"
                @blur="commitInlineText"
                @click.stop
              />
              <template v-else>
                <button
                  v-if="row.adjustable"
                  type="button"
                  class="arrow-btn"
                  :aria-label="`Previous ${row.label}`"
                  @click.stop="adjustProfileRow(idx, -1)"
                >&#9664;</button>
                <span class="val-text">{{ row.display }}</span>
                <button
                  v-if="row.adjustable"
                  type="button"
                  class="arrow-btn"
                  :aria-label="`Next ${row.label}`"
                  @click.stop="adjustProfileRow(idx, 1)"
                >&#9654;</button>
              </template>
            </span>
          </ConfigMenuBar>
        </div>
      </section>

      <!-- ========================================================= SCREEN 5: FIGHTING STYLE & AKI RIG -->
      <section v-else-if="screen === 'fightingStyle' && currentState" class="layer-left-rail" aria-label="Fighting style and AKI Rig">
        <div class="menu-stack menu-stack--rail menu-stack--scroll">
          <ConfigMenuBar
            v-for="(row, idx) in styleRows"
            :key="row.key"
            as="div"
            variant="value"
            :active="!styleFocusBack && styleCursor === idx"
            :data-style-row="row.key"
            @mouseenter="hoverStyle(idx)"
            @click="activateStyleRow(idx)"
          >
            <span class="game-bar__k">{{ row.label }}</span>
            <span class="game-bar__v">
              <button
                v-if="row.adjustable"
                type="button"
                class="arrow-btn"
                :aria-label="`Previous ${row.label}`"
                @click.stop="adjustStyleRow(idx, -1)"
              >&#9664;</button>
              <span class="val-text">{{ row.display }}</span>
              <button
                v-if="row.adjustable"
                type="button"
                class="arrow-btn"
                :aria-label="`Next ${row.label}`"
                @click.stop="adjustStyleRow(idx, 1)"
              >&#9654;</button>
            </span>
          </ConfigMenuBar>

          <div v-if="rigDiagnostics" class="rig-readout">
            <div><span>RIG</span><strong>{{ rigDiagnostics.rigName }}</strong></div>
            <div><span>BONES</span><strong>{{ rigDiagnostics.totalBones }} AKI</strong></div>
            <div><span>PELVIS Y</span><strong>{{ rigDiagnostics.pelvisWorldY.toFixed(3) }} m</strong></div>
            <div><span>HEAD Y</span><strong>{{ rigDiagnostics.headWorldY.toFixed(3) }} m</strong></div>
          </div>
        </div>
      </section>

      <!-- ========================================================= SCREEN 6: PARAMETERS (30-PT BUDGET) -->
      <section v-else-if="screen === 'parameter' && currentState" class="layer-parameters" aria-label="Wrestler parameters">
        <div class="param-budget" :class="{ 'param-budget--cap': statBudget >= WRESTLER_LIMITS.maxStatBudget }" data-stat-budget>
          STAT BUDGET: {{ statBudget }} / {{ WRESTLER_LIMITS.maxStatBudget }} PTS
        </div>

        <div class="param-col" aria-label="Offense parameters">
          <h3 class="param-col__heading">OFFENSE</h3>
          <div class="param-col__list">
            <ConfigParamSlider
              v-for="(row, idx) in offenseRows"
              :key="row.key"
              :label="row.label"
              :aria-label="`Offense ${row.label}`"
              :value="row.value"
              :min="1"
              :max="5"
              :active="paramFocus.zone === 'offense' && paramFocus.index === idx"
              :data-param-row="row.key"
              @hover="hoverParam('offense', idx)"
              @step="stepParam('attack', row.part, $event, true)"
              @change="setParamValue('attack', row.part, $event)"
            />
          </div>
        </div>

        <div class="param-col" aria-label="Defense parameters">
          <h3 class="param-col__heading">DEFENSE</h3>
          <div class="param-col__list">
            <ConfigParamSlider
              v-for="(row, idx) in defenseRows"
              :key="row.key"
              :label="row.label"
              :aria-label="`Defense ${row.label}`"
              :value="row.value"
              :min="1"
              :max="5"
              :active="paramFocus.zone === 'defense' && paramFocus.index === idx"
              :data-param-row="row.key"
              @hover="hoverParam('defense', idx)"
              @step="stepParam('defence', row.part, $event, true)"
              @change="setParamValue('defence', row.part, $event)"
            />
          </div>
        </div>
      </section>

      <!-- ========================================================= SCREEN 7: ALLY / ENEMY -->
      <section v-else-if="screen === 'allyEnemy' && currentState" class="layer-left-rail" aria-label="Ally and enemy">
        <div class="menu-stack menu-stack--rail">
          <ConfigMenuBar
            v-for="(row, idx) in allyRows"
            :key="row.key"
            as="div"
            variant="value"
            :active="!allyFocusBack && allyCursor === idx"
            @mouseenter="hoverAlly(idx)"
            @click="adjustAllyRow(idx, 1)"
          >
            <span class="game-bar__k">{{ row.label }}</span>
            <span class="game-bar__v">
              <button type="button" class="arrow-btn" :aria-label="`Previous ${row.label}`" @click.stop="adjustAllyRow(idx, -1)">&#9664;</button>
              <span class="val-text">{{ row.display }}</span>
              <button type="button" class="arrow-btn" :aria-label="`Next ${row.label}`" @click.stop="adjustAllyRow(idx, 1)">&#9654;</button>
            </span>
          </ConfigMenuBar>
        </div>
      </section>

      <!-- Quick Swatch / Option / Move Picker Modal -->
      <ConfigQuickPicker
        v-if="picker"
        :title="picker.title"
        :window-items="pickerWindow"
        :total-count="picker.items.length"
        :offset="picker.offset"
        :cursor="picker.cursor"
        :current-value="picker.currentValue"
        :is-colour="picker.isColour"
        @hover="hoverPicker"
        @choose="choosePicker"
        @close="closePicker"
      />

      <!-- Bottom N64 Controller Hint Bar -->
      <ConfigControllerBar :hints="controllerHints" />
    </template>
  </ConfigScreenShell>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef } from "vue";
import { acquireAudioLease, type AudioLease } from "@/audio/menuAudio";
import {
  CREATOR_PREVIEW_ANIMATIONS,
  loadBundledCreatorWrestler,
  loadCreatorManifest,
  loadCreatorRoster,
} from "@/data/characters/creatorAssets";
import {
  CharacterLookBook,
  HEIGHT_CLASSES,
  heightScaleFor,
  heightText,
  type CharacterManifest,
  type CostumeRecipe,
  type WrestlerCostume,
  type WrestlerDocument,
  type WrestlerSummary,
} from "@/data/characters/characterLook";
import {
  APPEARANCE_LEFT_CATEGORIES,
  APPEARANCE_RIGHT_CATEGORIES,
  CHARACTER_OPTIONS_ITEMS,
  FIGHTING_STYLE_NAMES,
  PARAMETER_PARTS,
  moveAppearanceFocus,
  moveParameterFocus,
  type AppearanceCategorySpec,
  type AppearanceFocus,
  type CharacterOptionId,
  type ParameterFocus,
  type ParameterPart,
} from "@/data/characters/characterMenus";
import {
  EMPTY_MOVE_LABEL,
  MOVESET_DONOR_OPTIONS,
  MOVE_SLOT_CATEGORIES,
  eligibleMastersForSlot,
  resolveEditableSlots,
  type EditableSlotAssignment,
  type MoveSlotCategory,
} from "@/data/characters/movesetEditor";
import {
  buildPersistableRecord,
  cloneAsCreatedRecord,
  createNewWrestlerRecord,
  editorStateFromBundledDoc,
  editorStateFromCreatedRecord,
  exportableWrestlerJson,
  summaryFromSavedRecord,
  weightClassLabel,
  type EditorWrestlerState,
} from "@/data/characters/cawRecords";
import {
  WRESTLER_LIMITS,
  bundledWrestlerEditById,
  saves,
  statBudgetTotal,
  userWrestlerById,
  userWrestlers,
  type BundledWrestlerEditRecord,
  type CreatedWrestlerRecord,
} from "@/data/save/runtime";
import { validateCreatedWrestler } from "@/data/save/wrestlers";
import {
  CharacterStage,
  type AkiRigDiagnostics,
  type CharacterFacts,
  type StagePlaybackSnapshot,
  type StageViewPreset,
} from "@/renderer/character/CharacterStage";
import { inputRouter, type RoutedMenuInput } from "@/game/InputRouter";
import type { VirtualInput } from "@/game/VirtualController";
import type { ControllerHintItem } from "@/ui/controllerIcons";
import {
  ConfigBreadcrumbHeader,
  ConfigControllerBar,
  ConfigMenuBar,
  ConfigParamSlider,
  ConfigPreviewBooth,
  ConfigQuickPicker,
  ConfigScreenShell,
  type ConfigBoothLayout,
  type ConfigPickerItem,
} from "@/ui/configuration-menus";

const emit = defineEmits<{ back: [] }>();

type ScreenId =
  | "roster"
  | "options"
  | "appearance"
  | "appearanceDetail"
  | "moves"
  | "movesDetail"
  | "profile"
  | "fightingStyle"
  | "parameter"
  | "allyEnemy";

const HEIGHT_VALUES = [...Array.from({ length: 36 }, (_, i) => i), ...Object.keys(HEIGHT_CLASSES).map(Number)];
const CAMERA_PRESETS: readonly StageViewPreset[] = ["front", "side", "back", "head"];
const MOVES_WINDOW = 9;
const PICKER_WINDOW = 24;
const MOVE_RESET_VALUE = "__reset_donor__";
const MOVE_EMPTY_VALUE = "__empty__";

// ------------------------------------------------------------------ core state

const stageCanvas = ref<HTMLCanvasElement | null>(null);
const rosterSearchInput = ref<HTMLInputElement | null>(null);
const rosterListEl = ref<HTMLDivElement | null>(null);
const inlineTextInput = ref<HTMLInputElement[] | HTMLInputElement | null>(null);

const bootError = ref<string | null>(null);
const building = ref(false);
const stageReady = ref(false);
const exportingGlb = ref(false);
const ignoreHover = ref(false);
const typing = ref(false);

const screen = ref<ScreenId>("roster");
const manifest = shallowRef<CharacterManifest | null>(null);
const lookBook = shallowRef<CharacterLookBook | null>(null);
const bundledSummaries = shallowRef<WrestlerSummary[]>([]);
const defaultTemplate = shallowRef<WrestlerDocument | null>(null);

const selectedId = ref<string>("default");
const currentState = ref<EditorWrestlerState | null>(null);
const costumeIndex = ref(0);
const entranceMode = ref(false);
const recipe = shallowRef<CostumeRecipe | null>(null);
const facts = ref<CharacterFacts | null>(null);
const rigDiagnostics = ref<AkiRigDiagnostics | null>(null);

// Per-screen D-Pad cursors
const rosterSearch = ref("");
const rosterCursor = ref(1);
const rosterFocusBack = ref(false);

const optionsCursor = ref(0);
const optionsFocusBack = ref(false);

const appearanceFocus = ref<AppearanceFocus>({ zone: "left", index: 0 });
const activeCategory = shallowRef<AppearanceCategorySpec | null>(null);
const detailCursor = ref(0);
const detailFocusBack = ref(false);
const savedEntranceBeforeCategory = ref(false);

const movesCursor = ref(0); // 0 = DONOR MOVESET, 1..11 = MOVE_SLOT_CATEGORIES
const movesFocusBack = ref(false);
const activeMoveCategory = shallowRef<MoveSlotCategory | null>(null);
const moveSlotCursor = ref(0);
const moveSlotOffset = ref(0);
const movesDetailFocusBack = ref(false);
const activeMovePreviewName = ref("");

const profileCursor = ref(0);
const profileFocusBack = ref(false);
const editingTextKey = ref<string | null>(null);
const inlineTextValue = ref("");
const confirmingDelete = ref(false);

const styleCursor = ref(0);
const styleFocusBack = ref(false);
const stancePresetIndex = ref(0);
const cameraPresetIndex = ref(0);

const paramFocus = ref<ParameterFocus>({ zone: "offense", index: 0 });

const allyCursor = ref(0);
const allyFocusBack = ref(false);

interface PickerItem extends ConfigPickerItem {
  readonly previewFile?: number | null;
}

type PickerKind =
  | { kind: "look"; fieldName: string }
  | { kind: "donor" }
  | { kind: "moveSlot"; slot: number; donorMasterId: number | null };

interface PickerState {
  title: string;
  target: PickerKind;
  isColour: boolean;
  items: PickerItem[];
  currentValue: number | string;
  cursor: number;
  offset: number;
}
const picker = ref<PickerState | null>(null);

const stageState = reactive({
  model: true,
  skeleton: false,
  textured: true,
  rotate: false,
  playing: true,
  boneScale: 1.0,
  speed: 1.0,
});

const playback = reactive<StagePlaybackSnapshot>({
  fileId: CREATOR_PREVIEW_ANIMATIONS[0].fileId,
  clipName: CREATOR_PREVIEW_ANIMATIONS[0].label,
  playing: true,
  frame: 0,
  from: 0,
  to: 0,
  fps: 30,
  loadingClip: false,
  clipError: null,
});

const toastMessage = ref("");
const toastError = ref(false);
let toastTimer = 0;

let stage: CharacterStage | null = null;
let audioLease: AudioLease | null = null;
let stopMenuInput: (() => void) | null = null;
let figureTicket = 0;
let previewDebounce = 0;
let persistTail: Promise<void> = Promise.resolve();
let disposed = false;

function showToast(text: string, error = false): void {
  toastMessage.value = text;
  toastError.value = error;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage.value = "";
  }, error ? 4200 : 2600);
}

function cue(name: "move" | "select" | "back" | "deny" | "toggle"): void {
  audioLease?.playMenuCue(name);
}

// ------------------------------------------------------------------ computed layout & headers

const boothLayout = computed<ConfigBoothLayout>(() => {
  if (screen.value === "roster" || screen.value === "options") return "split-right";
  if (screen.value === "appearance" || screen.value === "parameter") return "framed-center";
  if (screen.value === "moves") return "framed-moves";
  if (screen.value === "movesDetail") return "framed-moves-detail";
  return "framed-rail";
});

const boothCenterX = computed(() => {
  if (screen.value === "appearance" || screen.value === "parameter") return 500;
  if (screen.value === "roster" || screen.value === "options") return 480;
  if (screen.value === "moves" || screen.value === "movesDetail") return 360;
  return 340;
});

const topBreadcrumb = computed(() => (screen.value === "roster" ? "CHARACTER EDITOR" : "CHARACTER OPTIONS"));

const secondBreadcrumb = computed(() => {
  switch (screen.value) {
    case "roster": return "SELECT WRESTLER";
    case "options": return "";
    case "appearance":
    case "appearanceDetail": return "APPEARANCE";
    case "moves":
    case "movesDetail": return "MOVES";
    case "profile": return "PROFILE";
    case "fightingStyle": return "FIGHTING STYLE";
    case "parameter": return "PARAMETERS";
    case "allyEnemy": return "ALLY / ENEMY";
  }
});

const thirdBreadcrumb = computed(() => {
  if (screen.value === "appearanceDetail") return activeCategory.value?.label ?? "";
  if (screen.value === "movesDetail") return activeMoveCategory.value?.label ?? "";
  return "";
});

const activeMovePreviewLabel = computed(() =>
  activeMovePreviewName.value || playback.clipName || "IDLE",
);

const isBackFocused = computed(() => {
  switch (screen.value) {
    case "roster": return rosterFocusBack.value;
    case "options": return optionsFocusBack.value;
    case "appearance": return appearanceFocus.value.zone === "back";
    case "appearanceDetail": return detailFocusBack.value;
    case "moves": return movesFocusBack.value;
    case "movesDetail": return movesDetailFocusBack.value;
    case "profile": return profileFocusBack.value;
    case "fightingStyle": return styleFocusBack.value;
    case "parameter": return paramFocus.value.zone === "back";
    case "allyEnemy": return allyFocusBack.value;
  }
});

const dpadHint = computed(() => {
  if (["appearanceDetail", "movesDetail", "parameter", "profile", "fightingStyle", "allyEnemy"].includes(screen.value)) {
    return "MOVE · ◀▶ CHANGE";
  }
  return "MOVE";
});

const aHint = computed(() => {
  if (screen.value === "appearanceDetail") return "PICK LIST";
  if (screen.value === "movesDetail") return "PICK MOVE";
  if (screen.value === "profile") return "EDIT / USE";
  if (screen.value === "parameter") return paramFocus.value.zone === "back" ? "BACK" : "+1";
  return "SELECT";
});

const lrHint = computed(() => {
  if (screen.value === "appearanceDetail") return "±10 STYLE";
  if (screen.value === "movesDetail") return "PAGE";
  if (screen.value === "parameter") return "OFFENSE / DEFENSE";
  return "COSTUME";
});

const controllerHints = computed<ControllerHintItem[]>(() => [
  { icons: ["dPad"], label: dpadHint.value },
  { icons: ["stick"], label: "ROTATE / ZOOM" },
  { icons: ["a"], label: aHint.value },
  { icons: ["b"], label: "BACK" },
  { icons: ["l", "r"], label: lrHint.value },
  { icons: ["z"], label: entranceMode.value ? "RING" : "ENTRANCE" },
  { icons: ["start"], label: stageState.playing ? "PAUSE" : "PLAY" },
]);

// ------------------------------------------------------------------ computed roster & active state

const allSummaries = computed<WrestlerSummary[]>(() => {
  const out: WrestlerSummary[] = [];
  for (const base of bundledSummaries.value) {
    const edit = bundledWrestlerEditById(base.id);
    if (edit) {
      out.push({
        ...base,
        fullName: edit.displayName || base.fullName,
        shortName: edit.shortName || base.shortName,
        ringName: edit.ringName ?? base.ringName,
        heightRaw: edit.combatProfile.heightRaw,
        weightRaw: Math.max(0, edit.combatProfile.weightLb - 100),
        edited: true,
      });
    } else {
      out.push(base);
    }
  }
  for (const created of userWrestlers()) {
    out.push(summaryFromSavedRecord(created));
  }
  return out;
});

type RosterListItem =
  | { kind: "create"; key: string; label: string; badge?: string; slot?: number }
  | { kind: "wrestler"; key: string; label: string; badge?: string; slot: number; summary: WrestlerSummary };

const rosterItems = computed<RosterListItem[]>(() => {
  const query = rosterSearch.value.trim().toLowerCase();
  const list: RosterListItem[] = [
    { kind: "create", key: "__create__", label: "+ CREATE NEW WRESTLER", badge: "NEW" },
  ];
  allSummaries.value.forEach((summary, idx) => {
    if (query) {
      const hay = [summary.fullName, summary.shortName, summary.ringName, summary.id]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(query)) return;
    }
    list.push({
      kind: "wrestler",
      key: summary.id,
      label: summary.fullName,
      badge: summary.custom ? "CUSTOM" : summary.edited ? "EDITED" : undefined,
      slot: idx + 1,
      summary,
    });
  });
  return list;
});

const currentIsCustom = computed(() => Boolean(currentState.value?.source === "user" && userWrestlerById(selectedId.value)));
const currentIsEdited = computed(() => !currentIsCustom.value && Boolean(bundledWrestlerEditById(selectedId.value)));

const activeCostume = computed<WrestlerCostume | null>(() => {
  const state = currentState.value;
  if (!state) return null;
  return state.costumes[costumeIndex.value] ?? state.costumes[0] ?? null;
});

const statBudget = computed(() => {
  const profile = currentState.value?.combatProfile;
  return profile ? statBudgetTotal(profile) : 0;
});

// ------------------------------------------------------------------ computed moveset assignments

const resolvedMovesetSlots = computed<readonly EditableSlotAssignment[]>(() => {
  const state = currentState.value;
  if (!state) return [];
  try {
    return resolveEditableSlots(state.moveset.donorId, state.moveset.slotOverrides);
  } catch {
    return resolveEditableSlots(state.moveset.donorId, {});
  }
});

const resolvedBySlot = computed(() => new Map(resolvedMovesetSlots.value.map((slot) => [slot.slot, slot])));

const overrideCount = computed(() => Object.keys(currentState.value?.moveset.slotOverrides ?? {}).length);

const donorDisplayName = computed(() => {
  const id = currentState.value?.moveset.donorId;
  return MOVESET_DONOR_OPTIONS.find((option) => option.id === id)?.displayName.toUpperCase() ?? (id ?? "STEVE AUSTIN").toUpperCase();
});

function categoryOverrideCount(categoryId: string): number {
  const cat = MOVE_SLOT_CATEGORIES.find((entry) => entry.id === categoryId);
  if (!cat) return 0;
  let count = 0;
  for (const slot of cat.slots) {
    if (resolvedBySlot.value.get(slot.slot)?.overridden) count += 1;
  }
  return count;
}

const categorySlotRows = computed(() => {
  const cat = activeMoveCategory.value;
  if (!cat) return [];
  return cat.slots.map((slot, index) => {
    const resolved = resolvedBySlot.value.get(slot.slot);
    return {
      index,
      slot: slot.slot,
      label: slot.label.toUpperCase(),
      requiresSpecial: slot.requiresSpecial,
      masterId: resolved?.masterId ?? null,
      donorMasterId: resolved?.donorMasterId ?? null,
      overridden: resolved?.overridden ?? false,
      name: (resolved?.name ?? EMPTY_MOVE_LABEL).toUpperCase(),
      actorFile: resolved?.actorFile ?? null,
    };
  });
});

const visibleMoveSlots = computed(() =>
  categorySlotRows.value.slice(moveSlotOffset.value, moveSlotOffset.value + MOVES_WINDOW),
);

// ------------------------------------------------------------------ computed screen rows

interface DetailRow {
  key: string;
  label: string;
  display: string;
  adjustable: boolean;
  fieldName?: string;
  swatch?: { colour: string | null; fallback: boolean } | null;
  action?: "height" | "weapon" | "entranceToggle" | "randomize" | "copyAll" | "reset";
}

const detailRows = computed<DetailRow[]>(() => {
  const cat = activeCategory.value;
  const lb = lookBook.value;
  const costume = activeCostume.value;
  const state = currentState.value;
  if (!cat || !lb || !costume || !state) return [];

  const rows: DetailRow[] = [];
  for (const fieldName of cat.fields) {
    const field = lb.field(fieldName);
    if (!field) continue;
    const val = lb.value(costume, fieldName);
    rows.push({
      key: `look:${fieldName}`,
      label: field.label.toUpperCase(),
      display: lb.label(field, val).toUpperCase(),
      adjustable: true,
      fieldName,
      swatch: lb.swatch(costume, field),
    });
  }

  if (cat.id === "body") {
    rows.push({
      key: "body:height",
      label: "HEIGHT",
      display: heightText(state.combatProfile.heightRaw).toUpperCase(),
      adjustable: true,
      action: "height",
    });
  }

  if (cat.id === "weapons_props") {
    const weapon = state.combatProfile.specificWeapon;
    rows.push(
      {
        key: "prop:weapon",
        label: "FAVOURITE WEAPON",
        display: weapon === 0 ? "NONE" : `WEAPON ${weapon}`,
        adjustable: true,
        action: "weapon",
      },
      {
        key: "prop:entranceMode",
        label: "PREVIEW MODE",
        display: entranceMode.value ? "ENTRANCE" : "RING",
        adjustable: true,
        action: "entranceToggle",
      },
      { key: "prop:randomize", label: "RANDOMIZE COSTUME", display: "PRESS A", adjustable: false, action: "randomize" },
      { key: "prop:copyAll", label: "COPY TO ALL 4 COSTUMES", display: "PRESS A", adjustable: false, action: "copyAll" },
      { key: "prop:reset", label: "RESET COSTUME", display: "PRESS A", adjustable: false, action: "reset" },
    );
  }

  return rows;
});

interface ProfileRow {
  key: string;
  label: string;
  display: string;
  adjustable: boolean;
  textField?: "displayName" | "shortName" | "ringName";
  danger?: boolean;
}

const profileRows = computed<ProfileRow[]>(() => {
  const state = currentState.value;
  if (!state) return [];
  const weightClass = weightClassLabel(state.combatProfile.weightLb).toUpperCase();
  const rows: ProfileRow[] = [
    { key: "displayName", label: "FULL NAME", display: state.displayName || "(EMPTY)", adjustable: false, textField: "displayName" },
    { key: "shortName", label: "SHORT NAME", display: state.shortName || "(EMPTY)", adjustable: false, textField: "shortName" },
    { key: "ringName", label: "RING NAME", display: state.ringName || "NONE", adjustable: false, textField: "ringName" },
    { key: "height", label: "HEIGHT", display: heightText(state.combatProfile.heightRaw).toUpperCase(), adjustable: true },
    { key: "weight", label: "WEIGHT", display: `${state.combatProfile.weightLb} LB (${weightClass})`, adjustable: true },
    { key: "costume", label: "COSTUME SLOT", display: `COSTUME ${costumeIndex.value + 1} / ${state.costumes.length}`, adjustable: true },
    { key: "exportGlb", label: "EXPORT AKI GLB", display: exportingGlb.value ? "BUILDING…" : "19-BONE .GLB", adjustable: false },
    { key: "downloadJson", label: "DOWNLOAD JSON", display: `${state.id.slice(0, 14)}.json`, adjustable: false },
    { key: "copyJson", label: "COPY JSON", display: "CLIPBOARD", adjustable: false },
    { key: "pasteJson", label: "PASTE JSON", display: "FROM CLIPBOARD", adjustable: false },
    { key: "clone", label: "CLONE WRESTLER", display: "NEW SLOT", adjustable: false },
  ];
  if (currentIsCustom.value) {
    rows.push({
      key: "delete",
      label: confirmingDelete.value ? "CONFIRM DELETE" : "DELETE WRESTLER",
      display: confirmingDelete.value ? "PRESS A AGAIN" : "REMOVE",
      adjustable: false,
      danger: true,
    });
  } else if (currentIsEdited.value) {
    rows.push({
      key: "revert",
      label: "REVERT TO BUNDLED",
      display: "RESTORE",
      adjustable: false,
      danger: true,
    });
  }
  return rows;
});

interface StyleRow {
  key: string;
  label: string;
  display: string;
  adjustable: boolean;
}

const styleRows = computed<StyleRow[]>(() => {
  const state = currentState.value;
  if (!state) return [];
  const cp = state.combatProfile;
  const styleName = FIGHTING_STYLE_NAMES[cp.fightingStyle] ?? `STYLE ${cp.fightingStyle}`;
  const baseName = MOVESET_DONOR_OPTIONS.find((option) => option.id === cp.baseProfileId)?.displayName ?? cp.baseProfileId;
  return [
    { key: "style", label: "FIGHTING STYLE", display: styleName.toUpperCase(), adjustable: true },
    { key: "baseProfile", label: "BASE COMBAT PROFILE", display: baseName.toUpperCase(), adjustable: true },
    { key: "stance", label: "PREVIEW STANCE", display: CREATOR_PREVIEW_ANIMATIONS[stancePresetIndex.value].label.toUpperCase(), adjustable: true },
    { key: "rig", label: "AKI RIG OVERLAY", display: stageState.skeleton ? "19 BONES" : "OFF", adjustable: true },
    { key: "shading", label: "MODEL SHADING", display: stageState.textured ? "TEXTURED" : "CLAY", adjustable: true },
    { key: "camera", label: "CAMERA ANGLE", display: CAMERA_PRESETS[cameraPresetIndex.value].toUpperCase(), adjustable: true },
    { key: "rotate", label: "AUTO-TURN", display: stageState.rotate ? "ON" : "OFF", adjustable: true },
    { key: "entrance", label: "ATTIRE MODE", display: entranceMode.value ? "ENTRANCE" : "RING", adjustable: true },
    { key: "speed", label: "SPEED", display: `${cp.speed} / 3`, adjustable: true },
    { key: "movementStyle", label: "MOVEMENT STANCE", display: `STANCE ${cp.movementStyle + 1}`, adjustable: true },
    { key: "reversalStyle", label: "REVERSAL STYLE", display: `STYLE ${cp.reversalStyle}`, adjustable: true },
    { key: "submissionSkill", label: "SUBMISSION SKILL", display: `${cp.submissionSkill} / 2`, adjustable: true },
  ];
});

interface ParamSliderRow {
  key: string;
  label: string;
  group: "attack" | "defence";
  part: ParameterPart;
  value: number;
}

const offenseRows = computed<ParamSliderRow[]>(() => {
  const cp = currentState.value?.combatProfile;
  if (!cp) return [];
  return PARAMETER_PARTS.map((part) => ({
    key: `attack.${part}`,
    label: part.toUpperCase(),
    group: "attack" as const,
    part,
    value: cp.attack[part],
  }));
});

const defenseRows = computed<ParamSliderRow[]>(() => {
  const cp = currentState.value?.combatProfile;
  if (!cp) return [];
  return PARAMETER_PARTS.map((part) => ({
    key: `defence.${part}`,
    label: part.toUpperCase(),
    group: "defence" as const,
    part,
    value: cp.defence[part],
  }));
});

const allyCandidates = computed(() => [
  "NONE",
  ...allSummaries.value.filter((s) => s.id !== "default" && s.id !== selectedId.value).map((s) => s.fullName),
]);

const allyRows = computed(() => {
  const cp = currentState.value?.combatProfile;
  if (!cp) return [];
  const rivals = cp.rivals ?? [];
  return [
    { key: "partner", label: "PARTNER / ALLY", display: (cp.partner || "NONE").toUpperCase() },
    { key: "rival0", label: "RIVAL 1", display: (rivals[0] || "NONE").toUpperCase() },
    { key: "rival1", label: "RIVAL 2", display: (rivals[1] || "NONE").toUpperCase() },
    { key: "rival2", label: "RIVAL 3", display: (rivals[2] || "NONE").toUpperCase() },
  ];
});

const pickerWindow = computed(() => {
  const p = picker.value;
  if (!p) return [];
  return p.items.slice(p.offset, p.offset + PICKER_WINDOW);
});

// ------------------------------------------------------------------ 3D building & IndexedDB persistence

async function refreshFigure(): Promise<void> {
  if (!stage || !lookBook.value || !currentState.value || !activeCostume.value) return;
  const ticket = ++figureTicket;
  building.value = true;

  const nextRecipe = lookBook.value.recipe(activeCostume.value, { entrance: entranceMode.value });
  recipe.value = nextRecipe;
  const scale = heightScaleFor(currentState.value.combatProfile.heightRaw);

  try {
    const summary = await stage.build(nextRecipe, scale);
    if (!summary || ticket !== figureTicket || disposed) return;
    facts.value = stage.facts();
    rigDiagnostics.value = stage.diagnostics();
    stageReady.value = true;
    building.value = false;
  } catch (err) {
    if (ticket !== figureTicket || disposed) return;
    building.value = false;
    showToast(err instanceof Error ? err.message : String(err), true);
  }
}

async function loadWrestlerState(id: string): Promise<EditorWrestlerState> {
  const lb = lookBook.value!;
  const custom = userWrestlerById(id);
  if (custom) {
    return editorStateFromCreatedRecord(custom, lb, defaultTemplate.value);
  }
  const bundled = await loadBundledCreatorWrestler(id);
  const edit = bundledWrestlerEditById(id);
  return editorStateFromBundledDoc(bundled, lb, edit);
}

async function loadAndShowWrestler(id: string, costume?: number): Promise<void> {
  confirmingDelete.value = false;
  selectedId.value = id;
  try {
    const state = await loadWrestlerState(id);
    if (disposed || selectedId.value !== id) return;
    currentState.value = state;
    const targetCostume = costume ?? state.activeCostume ?? 0;
    costumeIndex.value = Math.min(Math.max(0, targetCostume), state.costumes.length - 1);
    state.activeCostume = costumeIndex.value;
    await refreshFigure();
  } catch (err) {
    showToast(err instanceof Error ? err.message : String(err), true);
  }
}

function scheduleRosterPreview(idx: number): void {
  window.clearTimeout(previewDebounce);
  const item = rosterItems.value[idx];
  if (!item || item.kind !== "wrestler" || item.summary.id === selectedId.value) return;
  previewDebounce = window.setTimeout(() => {
    void loadAndShowWrestler(item.summary.id);
  }, 110);
}

function persistCurrent(): void {
  if (!currentState.value || !lookBook.value) return;
  currentState.value.activeCostume = costumeIndex.value;
  const record = buildPersistableRecord(currentState.value, lookBook.value);
  const stateId = currentState.value.id;
  persistTail = persistTail.then(async () => {
    try {
      const committed = record.source === "user"
        ? await saves.saveWrestler(record)
        : await saves.saveBundledWrestlerEdit(record);
      if (!disposed && currentState.value?.id === stateId) {
        currentState.value.revision = committed.revision;
        currentState.value.updatedAt = committed.updatedAt;
      }
    } catch (err) {
      if (!disposed) showToast(err instanceof Error ? err.message : "Could not save wrestler", true);
    }
  });
}

// ------------------------------------------------------------------ screen transitions

function transitionTo(next: ScreenId): void {
  ignoreHover.value = true;
  confirmingDelete.value = false;
  editingTextKey.value = null;
  picker.value = null;
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }

  const wasMoves = screen.value === "moves" || screen.value === "movesDetail";
  const willBeMoves = next === "moves" || next === "movesDetail";
  screen.value = next;

  if (stage) {
    if (willBeMoves && !wasMoves) {
      stage.setShowRing(true);
    } else if (!willBeMoves && wasMoves) {
      activeMovePreviewName.value = "";
      stage.setShowRing(false);
      void stage.setAnimation(CREATOR_PREVIEW_ANIMATIONS[stancePresetIndex.value].fileId);
    } else if (next === "appearance" || next === "parameter" || next === "options" || next === "roster") {
      stage.view("front");
    }
    void nextTick(() => stage?.resize());
  }
}

function focusBackByMouse(): void {
  if (ignoreHover.value) return;
  switch (screen.value) {
    case "roster": rosterFocusBack.value = true; break;
    case "options": optionsFocusBack.value = true; break;
    case "appearance": appearanceFocus.value = { zone: "back" }; break;
    case "appearanceDetail": detailFocusBack.value = true; break;
    case "moves": movesFocusBack.value = true; break;
    case "movesDetail": movesDetailFocusBack.value = true; break;
    case "profile": profileFocusBack.value = true; break;
    case "fightingStyle": styleFocusBack.value = true; break;
    case "parameter": paramFocus.value = { zone: "back" }; break;
    case "allyEnemy": allyFocusBack.value = true; break;
  }
}

function handleBackAction(): void {
  if (picker.value) {
    closePicker();
    return;
  }
  if (editingTextKey.value) {
    cancelInlineText();
    return;
  }
  cue("back");
  switch (screen.value) {
    case "roster":
      exitEditor();
      break;
    case "options":
      rosterFocusBack.value = false;
      transitionTo("roster");
      break;
    case "appearance":
    case "moves":
    case "profile":
    case "fightingStyle":
    case "parameter":
    case "allyEnemy":
      optionsFocusBack.value = false;
      transitionTo("options");
      break;
    case "appearanceDetail": {
      const wasEntrance = activeCategory.value?.entrance;
      activeCategory.value = null;
      detailFocusBack.value = false;
      if (wasEntrance && entranceMode.value !== savedEntranceBeforeCategory.value) {
        entranceMode.value = savedEntranceBeforeCategory.value;
        void refreshFigure();
      }
      transitionTo("appearance");
      break;
    }
    case "movesDetail":
      activeMoveCategory.value = null;
      movesDetailFocusBack.value = false;
      transitionTo("moves");
      break;
  }
}

function exitEditor(): void {
  cue("back");
  void persistTail.finally(() => {
    window.setTimeout(() => emit("back"));
  });
}

// ------------------------------------------------------------------ screen actions: roster & options

function hoverRoster(idx: number): void {
  if (ignoreHover.value) return;
  rosterFocusBack.value = false;
  if (rosterCursor.value !== idx) {
    rosterCursor.value = idx;
    scheduleRosterPreview(idx);
  }
}

async function activateRoster(idx: number): Promise<void> {
  rosterFocusBack.value = false;
  rosterCursor.value = idx;
  const item = rosterItems.value[idx];
  if (!item) return;
  if (item.kind === "create") {
    const created = await createNewWrestler();
    if (!created) return;
    cue("select");
    optionsCursor.value = 0;
    optionsFocusBack.value = false;
    transitionTo("options");
    return;
  }
  cue("select");
  await loadAndShowWrestler(item.summary.id);
  optionsCursor.value = 0;
  optionsFocusBack.value = false;
  transitionTo("options");
}

function hoverOptions(idx: number): void {
  if (ignoreHover.value) return;
  optionsFocusBack.value = false;
  optionsCursor.value = idx;
}

function openOptionScreen(id: CharacterOptionId): void {
  const idx = CHARACTER_OPTIONS_ITEMS.findIndex((i) => i.id === id);
  if (idx >= 0) optionsCursor.value = idx;
  optionsFocusBack.value = false;
  cue("select");

  if (id === "appearance") {
    appearanceFocus.value = { zone: "left", index: 0 };
    transitionTo("appearance");
  } else if (id === "moves") {
    movesCursor.value = 0;
    movesFocusBack.value = false;
    transitionTo("moves");
    previewMoveCategory(MOVE_SLOT_CATEGORIES[0]);
  } else if (id === "profile") {
    profileCursor.value = 0;
    profileFocusBack.value = false;
    transitionTo("profile");
  } else if (id === "fightingStyle") {
    styleCursor.value = 0;
    styleFocusBack.value = false;
    transitionTo("fightingStyle");
  } else if (id === "parameter") {
    paramFocus.value = { zone: "offense", index: 0 };
    transitionTo("parameter");
  } else if (id === "allyEnemy") {
    allyCursor.value = 0;
    allyFocusBack.value = false;
    transitionTo("allyEnemy");
  }
}

// ------------------------------------------------------------------ screen actions: appearance

function hoverAppearance(zone: "left" | "right", index: number): void {
  if (ignoreHover.value) return;
  appearanceFocus.value = { zone, index };
}

function openAppearanceCategory(cat: AppearanceCategorySpec): void {
  activeCategory.value = cat;
  detailCursor.value = 0;
  detailFocusBack.value = false;
  savedEntranceBeforeCategory.value = entranceMode.value;
  cue("select");

  if (cat.entrance && !entranceMode.value) {
    entranceMode.value = true;
    void refreshFigure();
  }
  transitionTo("appearanceDetail");
  stage?.view(cat.camera);
}

function hoverDetail(idx: number): void {
  if (ignoreHover.value) return;
  detailFocusBack.value = false;
  detailCursor.value = idx;
}

function adjustDetailRow(idx: number, delta: number): void {
  const row = detailRows.value[idx];
  const lb = lookBook.value;
  const costume = activeCostume.value;
  const state = currentState.value;
  if (!row || !lb || !costume || !state) return;

  if (row.fieldName) {
    const field = lb.field(row.fieldName);
    if (!field) return;
    const [first, last] = lb.range(costume, field);
    const span = last - first + 1;
    const cur = lb.value(costume, row.fieldName);
    const next = first + ((cur - first + delta + span * 100) % span);
    lb.setValue(costume, row.fieldName, next);
    persistCurrent();
    cue("move");
    void refreshFigure();
    return;
  }

  if (row.action === "height") {
    const curIdx = Math.max(0, HEIGHT_VALUES.indexOf(state.combatProfile.heightRaw));
    const nextRaw = HEIGHT_VALUES[(curIdx + delta + HEIGHT_VALUES.length) % HEIGHT_VALUES.length];
    state.combatProfile = { ...state.combatProfile, heightRaw: nextRaw };
    stage?.setHeightScale(heightScaleFor(nextRaw));
    rigDiagnostics.value = stage?.diagnostics() ?? null;
    persistCurrent();
    cue("move");
  } else if (row.action === "weapon") {
    const next = (state.combatProfile.specificWeapon + delta + 64) % 64;
    state.combatProfile = { ...state.combatProfile, specificWeapon: next };
    persistCurrent();
    cue("move");
  } else if (row.action === "entranceToggle") {
    toggleEntranceMode();
  }
}

function activateDetailRow(idx: number): void {
  detailFocusBack.value = false;
  detailCursor.value = idx;
  const row = detailRows.value[idx];
  const lb = lookBook.value;
  const costume = activeCostume.value;
  const state = currentState.value;
  if (!row || !lb || !costume || !state) return;

  if (row.fieldName) {
    const field = lb.field(row.fieldName);
    if (!field) return;
    const [first, last] = lb.range(costume, field);
    const currentValue = lb.value(costume, row.fieldName);
    const items: PickerItem[] = [];
    for (let v = first; v <= last; v += 1) {
      let colour: string | null | undefined;
      if (field.kind === "colour") colour = v ? (lb.swatches.costume[v] ?? null) : null;
      else if (field.swatch) colour = lb.swatches[field.swatch][v] ?? null;
      items.push({ value: v, label: lb.label(field, v).toUpperCase(), colour });
    }
    const cursor = Math.max(0, currentValue - first);
    const offset = Math.min(Math.max(0, cursor - Math.floor(PICKER_WINDOW / 2)), Math.max(0, items.length - PICKER_WINDOW));
    picker.value = {
      title: field.label.toUpperCase(),
      target: { kind: "look", fieldName: row.fieldName },
      isColour: field.kind === "colour" || Boolean(field.swatch),
      items,
      currentValue,
      cursor,
      offset,
    };
    cue("select");
    return;
  }

  if (row.action === "randomize") {
    lb.randomize(costume);
    persistCurrent();
    cue("select");
    showToast("COSTUME RANDOMIZED");
    void refreshFigure();
  } else if (row.action === "copyAll") {
    state.costumes.forEach((target, i) => {
      if (i === costumeIndex.value) return;
      for (const field of lb.fields) lb.setValue(target, field.name, lb.value(costume, field.name));
    });
    persistCurrent();
    cue("select");
    showToast(`COPIED COSTUME ${costumeIndex.value + 1} TO ALL 4`);
  } else if (row.action === "reset") {
    for (const field of lb.fields) lb.setValue(costume, field.name, 0);
    persistCurrent();
    cue("back");
    showToast(`COSTUME ${costumeIndex.value + 1} RESET`);
    void refreshFigure();
  } else if (row.action === "entranceToggle") {
    toggleEntranceMode();
  }
}

// ------------------------------------------------------------------ screen actions: moves (Option 2 full combat slot editor)

function previewMoveFile(fileId: number | null, label: string): void {
  activeMovePreviewName.value = label;
  if (!stage) return;
  if (fileId !== null) {
    if (playback.fileId === fileId) stage.replayAnimation();
    else void stage.setAnimation(fileId);
  } else {
    void stage.setAnimation(CREATOR_PREVIEW_ANIMATIONS[stancePresetIndex.value].fileId);
  }
}

function previewMoveCategory(cat: MoveSlotCategory): void {
  for (const slot of cat.slots) {
    const resolved = resolvedBySlot.value.get(slot.slot);
    if (resolved?.actorFile) {
      previewMoveFile(resolved.actorFile, resolved.name.toUpperCase());
      return;
    }
  }
  previewMoveFile(null, cat.label);
}

function stepDonor(delta: number): void {
  const state = currentState.value;
  if (!state) return;
  const idx = Math.max(0, MOVESET_DONOR_OPTIONS.findIndex((opt) => opt.id === state.moveset.donorId));
  const next = MOVESET_DONOR_OPTIONS[(idx + delta + MOVESET_DONOR_OPTIONS.length) % MOVESET_DONOR_OPTIONS.length];
  if (!next) return;
  state.moveset = { donorId: next.id, slotOverrides: {} };
  persistCurrent();
  cue("move");
  showToast(`DONOR MOVESET: ${next.displayName.toUpperCase()}`);
  previewMoveCategory(MOVE_SLOT_CATEGORIES[0]);
}

function openDonorPicker(): void {
  const state = currentState.value;
  if (!state) return;
  const items: PickerItem[] = MOVESET_DONOR_OPTIONS.map((opt) => ({
    value: opt.id,
    label: opt.displayName.toUpperCase(),
  }));
  const cursor = Math.max(0, items.findIndex((item) => item.value === state.moveset.donorId));
  const offset = Math.min(Math.max(0, cursor - Math.floor(PICKER_WINDOW / 2)), Math.max(0, items.length - PICKER_WINDOW));
  picker.value = {
    title: "DONOR MOVESET",
    target: { kind: "donor" },
    isColour: false,
    items,
    currentValue: state.moveset.donorId,
    cursor,
    offset,
  };
  cue("select");
}

function hoverMovesRow(idx: number): void {
  if (ignoreHover.value) return;
  movesFocusBack.value = false;
  if (movesCursor.value !== idx) {
    movesCursor.value = idx;
    if (idx > 0) previewMoveCategory(MOVE_SLOT_CATEGORIES[idx - 1]);
  }
}

function activateMovesRow(idx: number): void {
  movesFocusBack.value = false;
  movesCursor.value = idx;
  if (idx === 0) {
    openDonorPicker();
    return;
  }
  const cat = MOVE_SLOT_CATEGORIES[idx - 1];
  if (!cat) return;
  activeMoveCategory.value = cat;
  moveSlotCursor.value = 0;
  moveSlotOffset.value = 0;
  movesDetailFocusBack.value = false;
  cue("select");
  transitionTo("movesDetail");
  const first = categorySlotRows.value[0];
  if (first) previewMoveFile(first.actorFile, first.name);
}

function applySlotOverride(slotNumber: number, value: number | null | typeof MOVE_RESET_VALUE): void {
  const state = currentState.value;
  if (!state) return;
  const nextOverrides: Record<string, number | null> = { ...state.moveset.slotOverrides };
  const key = String(slotNumber);
  if (value === MOVE_RESET_VALUE) {
    delete nextOverrides[key];
  } else {
    const donorMaster = resolvedBySlot.value.get(slotNumber)?.donorMasterId ?? null;
    if (value === donorMaster) delete nextOverrides[key];
    else nextOverrides[key] = value;
  }
  state.moveset = { donorId: state.moveset.donorId, slotOverrides: nextOverrides };
  persistCurrent();
}

function hoverMoveSlot(index: number): void {
  if (ignoreHover.value) return;
  movesDetailFocusBack.value = false;
  if (moveSlotCursor.value !== index) {
    moveSlotCursor.value = index;
    const row = categorySlotRows.value[index];
    if (row) previewMoveFile(row.actorFile, row.name);
  }
}

function stepMoveSlot(index: number, delta: number): void {
  const row = categorySlotRows.value[index];
  if (!row) return;
  const candidates = eligibleMastersForSlot(row.slot);
  const pool: (number | null)[] = [null, ...candidates.map((c) => c.masterId)];
  const curIdx = Math.max(0, pool.indexOf(row.masterId));
  const nextMaster = pool[(curIdx + delta + pool.length) % pool.length];
  applySlotOverride(row.slot, nextMaster);
  cue("move");
  const updated = categorySlotRows.value[index];
  if (updated) previewMoveFile(updated.actorFile, updated.name);
}

function openMoveSlotPicker(index: number): void {
  movesDetailFocusBack.value = false;
  moveSlotCursor.value = index;
  const row = categorySlotRows.value[index];
  if (!row) return;
  const candidates = eligibleMastersForSlot(row.slot);
  const items: PickerItem[] = [
    { value: MOVE_RESET_VALUE, label: "RESET TO DONOR", previewFile: null },
    { value: MOVE_EMPTY_VALUE, label: EMPTY_MOVE_LABEL, previewFile: null },
    ...candidates.map((candidate) => ({
      value: candidate.masterId,
      label: candidate.name.toUpperCase(),
      previewFile: candidate.actorFile,
    })),
  ];
  const currentValue: number | string = row.masterId === null ? MOVE_EMPTY_VALUE : row.masterId;
  const found = items.findIndex((item) => item.value === currentValue);
  const cursor = found >= 0 ? found : 0;
  const offset = Math.min(Math.max(0, cursor - Math.floor(PICKER_WINDOW / 2)), Math.max(0, items.length - PICKER_WINDOW));
  picker.value = {
    title: row.label,
    target: { kind: "moveSlot", slot: row.slot, donorMasterId: row.donorMasterId },
    isColour: false,
    items,
    currentValue,
    cursor,
    offset,
  };
  cue("select");
}

function syncMovesOffset(): void {
  const n = categorySlotRows.value.length;
  if (moveSlotCursor.value < moveSlotOffset.value) {
    moveSlotOffset.value = moveSlotCursor.value;
  } else if (moveSlotCursor.value >= moveSlotOffset.value + MOVES_WINDOW) {
    moveSlotOffset.value = Math.min(Math.max(0, n - MOVES_WINDOW), moveSlotCursor.value - MOVES_WINDOW + 1);
  }
}

// ------------------------------------------------------------------ shared picker handlers

function hoverPicker(index: number): void {
  const p = picker.value;
  if (!p) return;
  p.cursor = index;
  if (p.target.kind === "moveSlot") {
    const item = p.items[index];
    if (item?.previewFile) previewMoveFile(item.previewFile, item.label);
  }
}

function choosePicker(index: number): void {
  const p = picker.value;
  if (!p || !currentState.value) return;
  const item = p.items[index];
  if (!item) return;

  if (p.target.kind === "look") {
    const lb = lookBook.value;
    const costume = activeCostume.value;
    if (!lb || !costume) return;
    lb.setValue(costume, p.target.fieldName, Number(item.value));
    persistCurrent();
    picker.value = null;
    cue("select");
    void refreshFigure();
    return;
  }

  if (p.target.kind === "donor") {
    currentState.value.moveset = { donorId: String(item.value), slotOverrides: {} };
    persistCurrent();
    picker.value = null;
    cue("select");
    showToast(`DONOR MOVESET: ${item.label}`);
    previewMoveCategory(MOVE_SLOT_CATEGORIES[0]);
    return;
  }

  if (p.target.kind === "moveSlot") {
    const chosen = item.value === MOVE_RESET_VALUE
      ? MOVE_RESET_VALUE
      : item.value === MOVE_EMPTY_VALUE
        ? null
        : Number(item.value);
    applySlotOverride(p.target.slot, chosen);
    picker.value = null;
    cue("select");
    const updated = categorySlotRows.value[moveSlotCursor.value];
    if (updated) {
      previewMoveFile(updated.actorFile, updated.name);
      showToast(`${updated.label}: ${updated.name}`);
    }
  }
}

function closePicker(): void {
  const p = picker.value;
  picker.value = null;
  cue("back");
  if (p?.target.kind === "moveSlot") {
    const row = categorySlotRows.value[moveSlotCursor.value];
    if (row) previewMoveFile(row.actorFile, row.name);
  }
}

// ------------------------------------------------------------------ screen actions: profile

function hoverProfile(idx: number): void {
  if (ignoreHover.value) return;
  profileFocusBack.value = false;
  profileCursor.value = idx;
}

function startInlineText(key: "displayName" | "shortName" | "ringName"): void {
  if (!currentState.value) return;
  editingTextKey.value = key;
  inlineTextValue.value = String(currentState.value[key] ?? "");
  typing.value = true;
  cue("select");
  void nextTick(() => {
    const el = inlineTextInput.value;
    const input = Array.isArray(el) ? el[0] : el;
    input?.focus();
    input?.select();
  });
}

function commitInlineText(): void {
  const key = editingTextKey.value as "displayName" | "shortName" | "ringName" | null;
  if (!key || !currentState.value) return;
  const maxLen = key === "shortName" ? 16 : 40;
  const trimmed = inlineTextValue.value.trim().slice(0, maxLen).trim();
  if (key === "ringName") {
    currentState.value.ringName = trimmed || null;
  } else if (trimmed) {
    currentState.value[key] = trimmed;
  }
  editingTextKey.value = null;
  typing.value = false;
  persistCurrent();
  cue("select");
}

function cancelInlineText(): void {
  editingTextKey.value = null;
  typing.value = false;
  cue("back");
}

function adjustProfileRow(idx: number, delta: number): void {
  const row = profileRows.value[idx];
  const state = currentState.value;
  if (!row || !state) return;
  confirmingDelete.value = false;

  if (row.key === "height") {
    const curIdx = Math.max(0, HEIGHT_VALUES.indexOf(state.combatProfile.heightRaw));
    const nextRaw = HEIGHT_VALUES[(curIdx + delta + HEIGHT_VALUES.length) % HEIGHT_VALUES.length];
    state.combatProfile = { ...state.combatProfile, heightRaw: nextRaw };
    stage?.setHeightScale(heightScaleFor(nextRaw));
    rigDiagnostics.value = stage?.diagnostics() ?? null;
    persistCurrent();
    cue("move");
  } else if (row.key === "weight") {
    const step = delta * 5;
    const next = Math.min(600, Math.max(100, state.combatProfile.weightLb + step));
    if (next === state.combatProfile.weightLb) {
      cue("deny");
      return;
    }
    state.combatProfile = { ...state.combatProfile, weightLb: next };
    persistCurrent();
    cue("move");
  } else if (row.key === "costume") {
    cycleCostume(delta);
  }
}

async function activateProfileRow(idx: number): Promise<void> {
  profileFocusBack.value = false;
  profileCursor.value = idx;
  const row = profileRows.value[idx];
  const state = currentState.value;
  const lb = lookBook.value;
  if (!row || !state || !lb) return;

  if (row.textField) {
    startInlineText(row.textField);
    return;
  }
  if (row.key === "exportGlb") {
    await exportCharacterGlb();
  } else if (row.key === "downloadJson") {
    const payload = exportableWrestlerJson(state, lb);
    downloadBlob(`${state.id}.json`, new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }));
    cue("select");
    showToast(`SAVED ${state.id}.json`);
  } else if (row.key === "copyJson") {
    try {
      await navigator.clipboard.writeText(JSON.stringify(exportableWrestlerJson(state, lb), null, 2));
      cue("select");
      showToast("COPIED WRESTLER JSON");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Copy failed", true);
    }
  } else if (row.key === "pasteJson") {
    try {
      const parsed: unknown = JSON.parse(await navigator.clipboard.readText());
      if (!parsed || typeof parsed !== "object") throw new Error("Clipboard does not hold wrestler JSON.");
      const candidate = { ...(parsed as Record<string, unknown>) };
      delete candidate.exportMeta;
      const merged: CreatedWrestlerRecord = {
        ...(buildPersistableRecord(state, lb) as CreatedWrestlerRecord),
        source: "user",
        id: state.source === "user" ? state.id : "caw_00000000-0000-4000-8000-000000000000",
        createdAt: state.createdAt ?? new Date().toISOString(),
        displayName: String(candidate.displayName ?? state.displayName),
        shortName: String(candidate.shortName ?? state.shortName),
        ringName: (candidate.ringName as string | null | undefined) ?? state.ringName,
        look: (candidate.look as CreatedWrestlerRecord["look"]) ?? buildPersistableRecord(state, lb).look,
        combatProfile: (candidate.combatProfile as CreatedWrestlerRecord["combatProfile"]) ?? state.combatProfile,
        moveset: (candidate.moveset as CreatedWrestlerRecord["moveset"]) ?? state.moveset,
      };
      validateCreatedWrestler(merged);
      const hydrated = editorStateFromCreatedRecord(merged, lb, defaultTemplate.value);
      state.displayName = hydrated.displayName;
      state.shortName = hydrated.shortName;
      state.ringName = hydrated.ringName;
      state.costumes = hydrated.costumes;
      state.activeCostume = hydrated.activeCostume;
      state.combatProfile = hydrated.combatProfile;
      state.moveset = hydrated.moveset;
      costumeIndex.value = hydrated.activeCostume;
      persistCurrent();
      cue("select");
      showToast("PASTED WRESTLER JSON");
      await refreshFigure();
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Paste failed", true);
    }
  } else if (row.key === "clone") {
    await cloneCurrentWrestler();
  } else if (row.key === "delete") {
    if (!confirmingDelete.value) {
      confirmingDelete.value = true;
      cue("toggle");
      return;
    }
    const name = state.displayName;
    const idToDelete = state.id;
    confirmingDelete.value = false;
    await persistTail;
    await saves.deleteWrestler(idToDelete);
    cue("back");
    showToast(`DELETED ${name}`);
    await loadAndShowWrestler("default", 0);
    rosterCursor.value = 1;
    transitionTo("roster");
  } else if (row.key === "revert") {
    const id = state.id;
    await persistTail;
    await saves.revertBundledWrestlerEdit(id);
    cue("back");
    showToast("REVERTED TO BUNDLED");
    await loadAndShowWrestler(id, costumeIndex.value);
  }
}

// ------------------------------------------------------------------ screen actions: style, param, ally

function hoverStyle(idx: number): void {
  if (ignoreHover.value) return;
  styleFocusBack.value = false;
  styleCursor.value = idx;
}

function adjustStyleRow(idx: number, delta: number): void {
  const row = styleRows.value[idx];
  const state = currentState.value;
  if (!row || !state) return;
  const cp = state.combatProfile;

  if (row.key === "style") {
    const next = (cp.fightingStyle + delta + FIGHTING_STYLE_NAMES.length) % FIGHTING_STYLE_NAMES.length;
    state.combatProfile = { ...cp, fightingStyle: next };
    persistCurrent();
    cue("move");
  } else if (row.key === "baseProfile") {
    const curIdx = Math.max(0, MOVESET_DONOR_OPTIONS.findIndex((opt) => opt.id === cp.baseProfileId));
    const next = MOVESET_DONOR_OPTIONS[(curIdx + delta + MOVESET_DONOR_OPTIONS.length) % MOVESET_DONOR_OPTIONS.length];
    if (next) {
      state.combatProfile = { ...cp, baseProfileId: next.id };
      persistCurrent();
      cue("move");
    }
  } else if (row.key === "stance") {
    stancePresetIndex.value = (stancePresetIndex.value + delta + CREATOR_PREVIEW_ANIMATIONS.length) % CREATOR_PREVIEW_ANIMATIONS.length;
    void stage?.setAnimation(CREATOR_PREVIEW_ANIMATIONS[stancePresetIndex.value].fileId);
    cue("move");
  } else if (row.key === "rig") {
    stageState.skeleton = !stageState.skeleton;
    stage?.setOption("skeleton", stageState.skeleton);
    cue("toggle");
  } else if (row.key === "shading") {
    stageState.textured = !stageState.textured;
    stage?.setOption("textured", stageState.textured);
    cue("toggle");
  } else if (row.key === "camera") {
    cameraPresetIndex.value = (cameraPresetIndex.value + delta + CAMERA_PRESETS.length) % CAMERA_PRESETS.length;
    stageState.rotate = false;
    stage?.view(CAMERA_PRESETS[cameraPresetIndex.value]);
    cue("move");
  } else if (row.key === "rotate") {
    stageState.rotate = !stageState.rotate;
    stage?.setOption("rotate", stageState.rotate);
    cue("toggle");
  } else if (row.key === "entrance") {
    toggleEntranceMode();
  } else if (row.key === "speed") {
    const next = Math.min(3, Math.max(1, cp.speed + delta)) as 1 | 2 | 3;
    if (next === cp.speed) return cue("deny");
    state.combatProfile = { ...cp, speed: next };
    persistCurrent();
    cue("move");
  } else if (row.key === "movementStyle") {
    const next = (cp.movementStyle + delta + 7) % 7;
    state.combatProfile = { ...cp, movementStyle: next };
    persistCurrent();
    cue("move");
  } else if (row.key === "reversalStyle") {
    const next = (cp.reversalStyle + delta + 6) % 6;
    state.combatProfile = { ...cp, reversalStyle: next };
    persistCurrent();
    cue("move");
  } else if (row.key === "submissionSkill") {
    const next = Math.min(2, Math.max(0, cp.submissionSkill + delta)) as 0 | 1 | 2;
    if (next === cp.submissionSkill) return cue("deny");
    state.combatProfile = { ...cp, submissionSkill: next };
    persistCurrent();
    cue("move");
  }
}

function activateStyleRow(idx: number): void {
  styleFocusBack.value = false;
  styleCursor.value = idx;
  adjustStyleRow(idx, 1);
}

function hoverParam(zone: "offense" | "defense", index: number): void {
  if (ignoreHover.value) return;
  paramFocus.value = { zone, index };
}

function setParamValue(group: "attack" | "defence", part: ParameterPart, value: number): void {
  const state = currentState.value;
  if (!state) return;
  const current = state.combatProfile[group][part];
  const requested = Math.min(5, Math.max(1, Math.round(value)));
  const currentTotal = statBudgetTotal(state.combatProfile);
  const maxAllowed = Math.min(5, current + Math.max(0, WRESTLER_LIMITS.maxStatBudget - currentTotal));
  const clamped = Math.min(requested, maxAllowed);
  if (clamped === current) {
    cue("deny");
    if (requested > maxAllowed) {
      showToast(`30-POINT BUDGET CAP REACHED (${WRESTLER_LIMITS.maxStatBudget}/${WRESTLER_LIMITS.maxStatBudget})`, true);
    }
    return;
  }
  const nextGroup = { ...state.combatProfile[group], [part]: clamped };
  state.combatProfile = { ...state.combatProfile, [group]: nextGroup };
  persistCurrent();
  cue("move");
  if (requested > maxAllowed) {
    showToast(`30-POINT BUDGET CAP REACHED (${WRESTLER_LIMITS.maxStatBudget}/${WRESTLER_LIMITS.maxStatBudget})`, true);
  }
}

function stepParam(group: "attack" | "defence", part: ParameterPart, delta: number, wrap = false): void {
  const state = currentState.value;
  if (!state) return;
  const current = state.combatProfile[group][part];
  let next = wrap ? ((current - 1 + delta + 5) % 5) + 1 : Math.min(5, Math.max(1, current + delta));
  if (wrap && delta > 0 && statBudgetTotal(state.combatProfile) + (next - current) > WRESTLER_LIMITS.maxStatBudget) {
    // Clicking the bar at the 30-pt cap wraps back to 1 instead of dead-ending.
    next = 1;
  }
  setParamValue(group, part, next);
}

function hoverAlly(idx: number): void {
  if (ignoreHover.value) return;
  allyFocusBack.value = false;
  allyCursor.value = idx;
}

function adjustAllyRow(idx: number, delta: number): void {
  const state = currentState.value;
  const pool = allyCandidates.value;
  if (!state || !pool.length) return;
  const cp = state.combatProfile;
  if (idx === 0) {
    const cur = Math.max(0, pool.indexOf(cp.partner ?? "NONE"));
    const next = pool[(cur + delta + pool.length) % pool.length];
    state.combatProfile = { ...cp, partner: next === "NONE" ? null : next };
  } else {
    const rivals = [...cp.rivals];
    const slot = idx - 1;
    while (rivals.length <= slot) rivals.push("");
    const cur = Math.max(0, pool.indexOf(rivals[slot] || "NONE"));
    const next = pool[(cur + delta + pool.length) % pool.length];
    rivals[slot] = next === "NONE" ? "" : next;
    state.combatProfile = { ...cp, rivals: rivals.filter(Boolean).slice(0, 3) };
  }
  persistCurrent();
  cue("move");
}

// ------------------------------------------------------------------ shared wrestler creation / cloning / export

async function createNewWrestler(): Promise<boolean> {
  if (!defaultTemplate.value || !lookBook.value) return false;
  if (userWrestlers().length >= WRESTLER_LIMITS.maxCreated) {
    cue("deny");
    showToast(`LIMIT REACHED: AT MOST ${WRESTLER_LIMITS.maxCreated} CREATED WRESTLERS PER SAVE`, true);
    return false;
  }
  try {
    const draft = createNewWrestlerRecord(defaultTemplate.value, lookBook.value, userWrestlers().length);
    await persistTail;
    const committed = await saves.saveWrestler(draft);
    showToast(`CREATED ${committed.displayName}`);
    await loadAndShowWrestler(committed.id, committed.look.activeCostume);
    return true;
  } catch (err) {
    cue("deny");
    showToast(err instanceof Error ? err.message : "Could not create wrestler", true);
    return false;
  }
}

async function cloneCurrentWrestler(): Promise<void> {
  if (!currentState.value || !lookBook.value) return;
  if (userWrestlers().length >= WRESTLER_LIMITS.maxCreated) {
    cue("deny");
    showToast(`LIMIT REACHED: AT MOST ${WRESTLER_LIMITS.maxCreated} CREATED WRESTLERS PER SAVE`, true);
    return;
  }
  try {
    const draft = cloneAsCreatedRecord(currentState.value, lookBook.value);
    await persistTail;
    const committed = await saves.saveWrestler(draft);
    cue("select");
    showToast(`CLONED AS ${committed.displayName}`);
    await loadAndShowWrestler(committed.id, costumeIndex.value);
  } catch (err) {
    cue("deny");
    showToast(err instanceof Error ? err.message : "Could not clone wrestler", true);
  }
}

function cycleCostume(delta: number): void {
  const state = currentState.value;
  if (!state || !state.costumes.length) return;
  const len = state.costumes.length;
  costumeIndex.value = (costumeIndex.value + delta + len) % len;
  state.activeCostume = costumeIndex.value;
  if (currentIsCustom.value || currentIsEdited.value) persistCurrent();
  cue("move");
  void refreshFigure();
}

function toggleEntranceMode(): void {
  entranceMode.value = !entranceMode.value;
  cue("toggle");
  void refreshFigure();
}

function togglePlay(): void {
  if (screen.value === "movesDetail" && !stageState.playing) {
    stage?.replayAnimation();
    stageState.playing = true;
    cue("toggle");
    return;
  }
  stageState.playing = !stageState.playing;
  stage?.setOption("playing", stageState.playing);
  cue("toggle");
}

function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportCharacterGlb(): Promise<void> {
  if (!stage || !currentState.value || exportingGlb.value) return;
  exportingGlb.value = true;
  try {
    const stem =
      (currentState.value.displayName || currentState.value.id)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || currentState.value.id;
    const glb = await stage.exportGlb(stem);
    const bytes = new Uint8Array(glb.byteLength);
    bytes.set(glb);
    downloadBlob(`${stem}-c${costumeIndex.value + 1}-aki.glb`, new Blob([bytes], { type: "model/gltf-binary" }));
    cue("select");
    showToast(`EXPORTED ${stem}-c${costumeIndex.value + 1}-aki.glb (19 AKI BONES)`);
  } catch (err) {
    showToast(err instanceof Error ? err.message : "GLB export failed", true);
  } finally {
    exportingGlb.value = false;
  }
}

// ------------------------------------------------------------------ D-Pad & InputRouter integration

const REPEATABLE = new Set<VirtualInput>(["up", "down", "left", "right"]);

function scrollActiveOptionIntoView(container: HTMLElement | null): void {
  void nextTick(() => {
    container?.querySelector<HTMLElement>(".game-bar--active")?.scrollIntoView({ block: "nearest" });
  });
}

function handlePickerInput(input: VirtualInput, repeat: boolean): void {
  const p = picker.value;
  if (!p) return;
  const cols = p.isColour ? 4 : 3;
  const n = p.items.length;

  let next = p.cursor;
  if (input === "up") next = Math.max(0, p.cursor - cols);
  else if (input === "down") next = Math.min(n - 1, p.cursor + cols);
  else if (input === "left") next = Math.max(0, p.cursor - 1);
  else if (input === "right") next = Math.min(n - 1, p.cursor + 1);
  else if (input === "l") next = Math.max(0, p.cursor - PICKER_WINDOW);
  else if (input === "r") next = Math.min(n - 1, p.cursor + PICKER_WINDOW);
  else if (input === "a" && !repeat) return choosePicker(p.cursor);
  else if (input === "b" && !repeat) return closePicker();
  else return;

  if (next === p.cursor) return cue("deny");
  p.cursor = next;
  if (next < p.offset) p.offset = Math.floor(next / cols) * cols;
  else if (next >= p.offset + PICKER_WINDOW) {
    p.offset = Math.min(Math.max(0, n - PICKER_WINDOW), Math.floor((next - PICKER_WINDOW + cols) / cols) * cols);
  }
  if (p.target.kind === "moveSlot") {
    const item = p.items[next];
    if (item?.previewFile) previewMoveFile(item.previewFile, item.label);
  }
  cue("move");
}

function onMappedInput({ input, event }: RoutedMenuInput): boolean {
  if (typing.value) return false;
  const repeat = Boolean(event instanceof KeyboardEvent && event.repeat);

  // Camera stick / C-buttons orbit & zoom the 3D AKI booth.
  if (input === "stickLeft" || input === "cLeft") { stage?.orbit(0.14, 0); return true; }
  if (input === "stickRight" || input === "cRight") { stage?.orbit(-0.14, 0); return true; }
  if (input === "stickUp" || input === "cUp") { stage?.zoom(0.94); return true; }
  if (input === "stickDown" || input === "cDown") { stage?.zoom(1.06); return true; }

  if (repeat && !REPEATABLE.has(input)) return true;

  if (input === "start" && !repeat) { togglePlay(); return true; }
  if (input === "z" && !repeat) { toggleEntranceMode(); return true; }

  if (picker.value) { handlePickerInput(input, repeat); return true; }

  const isUp = input === "up";
  const isDown = input === "down";
  const isLeft = input === "left";
  const isRight = input === "right";

  if (input === "b" && !repeat) { handleBackAction(); return true; }

  if ((input === "l" || input === "r") && !repeat) {
    const dir = input === "r" ? 1 : -1;
    if (screen.value === "appearanceDetail") {
      if (!detailFocusBack.value) adjustDetailRow(detailCursor.value, dir * 10);
      return true;
    }
    if (screen.value === "movesDetail") {
      const n = categorySlotRows.value.length;
      if (!n) return true;
      movesDetailFocusBack.value = false;
      moveSlotCursor.value = Math.min(n - 1, Math.max(0, moveSlotCursor.value + dir * MOVES_WINDOW));
      syncMovesOffset();
      const row = categorySlotRows.value[moveSlotCursor.value];
      if (row) previewMoveFile(row.actorFile, row.name);
      cue("move");
      return true;
    }
    if (screen.value === "parameter") {
      paramFocus.value = moveParameterFocus(paramFocus.value, "column");
      cue("move");
      return true;
    }
    cycleCostume(dir);
    return true;
  }

  if (screen.value === "roster") {
    const n = rosterItems.value.length;
    if (isRight) {
      if (!rosterFocusBack.value) { rosterFocusBack.value = true; cue("move"); }
      return true;
    }
    if (isLeft && rosterFocusBack.value) { rosterFocusBack.value = false; cue("move"); return true; }
    if (isUp || isDown) {
      rosterFocusBack.value = false;
      rosterCursor.value = (rosterCursor.value + (isDown ? 1 : -1) + n) % n;
      cue("move");
      scrollActiveOptionIntoView(rosterListEl.value);
      scheduleRosterPreview(rosterCursor.value);
      return true;
    }
    if (input === "a" && !repeat) {
      if (rosterFocusBack.value) handleBackAction();
      else void activateRoster(rosterCursor.value);
      return true;
    }
    return false;
  }

  if (screen.value === "options") {
    const n = CHARACTER_OPTIONS_ITEMS.length;
    if (isRight) { if (!optionsFocusBack.value) { optionsFocusBack.value = true; cue("move"); } return true; }
    if (isLeft && optionsFocusBack.value) { optionsFocusBack.value = false; cue("move"); return true; }
    if (isUp || isDown) {
      optionsFocusBack.value = false;
      optionsCursor.value = (optionsCursor.value + (isDown ? 1 : -1) + n) % n;
      cue("move");
      return true;
    }
    if (input === "a" && !repeat) {
      if (optionsFocusBack.value) handleBackAction();
      else openOptionScreen(CHARACTER_OPTIONS_ITEMS[optionsCursor.value].id);
      return true;
    }
    return false;
  }

  if (screen.value === "appearance") {
    const dir = isUp ? "up" : isDown ? "down" : isLeft ? "left" : isRight ? "right" : null;
    if (dir) {
      const next = moveAppearanceFocus(appearanceFocus.value, dir);
      if (next !== appearanceFocus.value) { appearanceFocus.value = next; cue("move"); }
      return true;
    }
    if (input === "a" && !repeat) {
      const cur = appearanceFocus.value;
      if (cur.zone === "back") handleBackAction();
      else {
        const cat = cur.zone === "left" ? APPEARANCE_LEFT_CATEGORIES[cur.index] : APPEARANCE_RIGHT_CATEGORIES[cur.index];
        if (cat) openAppearanceCategory(cat);
      }
      return true;
    }
    return false;
  }

  if (screen.value === "appearanceDetail") {
    const n = detailRows.value.length;
    if (isUp) {
      if (detailFocusBack.value) { detailFocusBack.value = false; detailCursor.value = Math.max(0, n - 1); }
      else if (detailCursor.value === 0) detailFocusBack.value = true;
      else detailCursor.value -= 1;
      cue("move");
      return true;
    }
    if (isDown) {
      if (detailFocusBack.value) { detailFocusBack.value = false; detailCursor.value = 0; }
      else detailCursor.value = (detailCursor.value + 1) % Math.max(1, n);
      cue("move");
      return true;
    }
    if (isLeft || isRight) {
      if (detailFocusBack.value) {
        if (isLeft) { detailFocusBack.value = false; cue("move"); }
        return true;
      }
      const row = detailRows.value[detailCursor.value];
      if (row?.adjustable) adjustDetailRow(detailCursor.value, isRight ? 1 : -1);
      else if (isRight) { detailFocusBack.value = true; cue("move"); }
      return true;
    }
    if (input === "a" && !repeat) {
      if (detailFocusBack.value) handleBackAction();
      else activateDetailRow(detailCursor.value);
      return true;
    }
    return false;
  }

  if (screen.value === "moves") {
    const n = MOVE_SLOT_CATEGORIES.length + 1;
    if (isUp || isDown) {
      movesFocusBack.value = false;
      movesCursor.value = (movesCursor.value + (isDown ? 1 : -1) + n) % n;
      cue("move");
      if (movesCursor.value > 0) previewMoveCategory(MOVE_SLOT_CATEGORIES[movesCursor.value - 1]);
      return true;
    }
    if (isLeft || isRight) {
      if (movesFocusBack.value) {
        if (isLeft) { movesFocusBack.value = false; cue("move"); }
        return true;
      }
      if (movesCursor.value === 0) {
        stepDonor(isRight ? 1 : -1);
        return true;
      }
      if (isRight) { movesFocusBack.value = true; cue("move"); }
      return true;
    }
    if (input === "a" && !repeat) {
      if (movesFocusBack.value) handleBackAction();
      else activateMovesRow(movesCursor.value);
      return true;
    }
    return false;
  }

  if (screen.value === "movesDetail") {
    const n = categorySlotRows.value.length;
    if (isUp) {
      if (movesDetailFocusBack.value) { movesDetailFocusBack.value = false; moveSlotCursor.value = Math.max(0, n - 1); }
      else if (moveSlotCursor.value === 0) movesDetailFocusBack.value = true;
      else moveSlotCursor.value -= 1;
      syncMovesOffset();
      cue("move");
      const row = categorySlotRows.value[moveSlotCursor.value];
      if (!movesDetailFocusBack.value && row) previewMoveFile(row.actorFile, row.name);
      return true;
    }
    if (isDown) {
      if (movesDetailFocusBack.value) { movesDetailFocusBack.value = false; moveSlotCursor.value = 0; }
      else moveSlotCursor.value = (moveSlotCursor.value + 1) % Math.max(1, n);
      syncMovesOffset();
      cue("move");
      const row = categorySlotRows.value[moveSlotCursor.value];
      if (row) previewMoveFile(row.actorFile, row.name);
      return true;
    }
    if (isLeft || isRight) {
      if (movesDetailFocusBack.value) {
        if (isLeft) { movesDetailFocusBack.value = false; cue("move"); }
        return true;
      }
      stepMoveSlot(moveSlotCursor.value, isRight ? 1 : -1);
      return true;
    }
    if (input === "a" && !repeat) {
      if (movesDetailFocusBack.value) handleBackAction();
      else openMoveSlotPicker(moveSlotCursor.value);
      return true;
    }
    return false;
  }

  if (screen.value === "profile") {
    const n = profileRows.value.length;
    if (isUp) {
      if (profileFocusBack.value) { profileFocusBack.value = false; profileCursor.value = Math.max(0, n - 1); }
      else if (profileCursor.value === 0) profileFocusBack.value = true;
      else profileCursor.value -= 1;
      confirmingDelete.value = false;
      cue("move");
      return true;
    }
    if (isDown) {
      if (profileFocusBack.value) { profileFocusBack.value = false; profileCursor.value = 0; }
      else profileCursor.value = (profileCursor.value + 1) % Math.max(1, n);
      confirmingDelete.value = false;
      cue("move");
      return true;
    }
    if (isLeft || isRight) {
      if (profileFocusBack.value) {
        if (isLeft) { profileFocusBack.value = false; cue("move"); }
        return true;
      }
      const row = profileRows.value[profileCursor.value];
      if (row?.adjustable) adjustProfileRow(profileCursor.value, isRight ? 1 : -1);
      else if (isRight) { profileFocusBack.value = true; cue("move"); }
      return true;
    }
    if (input === "a" && !repeat) {
      if (profileFocusBack.value) handleBackAction();
      else void activateProfileRow(profileCursor.value);
      return true;
    }
    return false;
  }

  if (screen.value === "fightingStyle") {
    const n = styleRows.value.length;
    if (isUp) {
      if (styleFocusBack.value) { styleFocusBack.value = false; styleCursor.value = n - 1; }
      else if (styleCursor.value === 0) styleFocusBack.value = true;
      else styleCursor.value -= 1;
      cue("move");
      return true;
    }
    if (isDown) {
      if (styleFocusBack.value) { styleFocusBack.value = false; styleCursor.value = 0; }
      else styleCursor.value = (styleCursor.value + 1) % n;
      cue("move");
      return true;
    }
    if (isLeft || isRight) {
      if (styleFocusBack.value) {
        if (isLeft) { styleFocusBack.value = false; cue("move"); }
        return true;
      }
      adjustStyleRow(styleCursor.value, isRight ? 1 : -1);
      return true;
    }
    if (input === "a" && !repeat) {
      if (styleFocusBack.value) handleBackAction();
      else activateStyleRow(styleCursor.value);
      return true;
    }
    return false;
  }

  if (screen.value === "parameter") {
    if (isUp || isDown) {
      paramFocus.value = moveParameterFocus(paramFocus.value, isUp ? "up" : "down");
      cue("move");
      return true;
    }
    if (isLeft || isRight) {
      const cur = paramFocus.value;
      if (cur.zone === "back") {
        if (isLeft) { paramFocus.value = moveParameterFocus(cur, "leftFromBack"); cue("move"); }
        return true;
      }
      const group = cur.zone === "offense" ? "attack" : "defence";
      const part = PARAMETER_PARTS[cur.index];
      if (part) stepParam(group, part, isRight ? 1 : -1);
      return true;
    }
    if (input === "a" && !repeat) {
      const cur = paramFocus.value;
      if (cur.zone === "back") handleBackAction();
      else {
        const group = cur.zone === "offense" ? "attack" : "defence";
        const part = PARAMETER_PARTS[cur.index];
        if (part) stepParam(group, part, 1, true);
      }
      return true;
    }
    return false;
  }

  if (screen.value === "allyEnemy") {
    const n = allyRows.value.length;
    if (isUp) {
      if (allyFocusBack.value) { allyFocusBack.value = false; allyCursor.value = n - 1; }
      else if (allyCursor.value === 0) allyFocusBack.value = true;
      else allyCursor.value -= 1;
      cue("move");
      return true;
    }
    if (isDown) {
      if (allyFocusBack.value) { allyFocusBack.value = false; allyCursor.value = 0; }
      else allyCursor.value = (allyCursor.value + 1) % n;
      cue("move");
      return true;
    }
    if (isLeft || isRight) {
      if (allyFocusBack.value) {
        if (isLeft) { allyFocusBack.value = false; cue("move"); }
        return true;
      }
      adjustAllyRow(allyCursor.value, isRight ? 1 : -1);
      return true;
    }
    if (input === "a" && !repeat && allyFocusBack.value) { handleBackAction(); return true; }
  }
  return false;
}

function onSearchShortcut(event: KeyboardEvent): void {
  if (typing.value || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "/" && screen.value === "roster") {
    event.preventDefault();
    rosterSearchInput.value?.focus();
  }
}

// ------------------------------------------------------------------ lifecycle

onMounted(async () => {
  audioLease = acquireAudioLease("menu", { musicDepth: 3 });
  stopMenuInput = inputRouter.openMenu(onMappedInput);
  document.addEventListener("keydown", onSearchShortcut);

  try {
    const [m, rosterIdx, defDoc] = await Promise.all([
      loadCreatorManifest(),
      loadCreatorRoster(),
      loadBundledCreatorWrestler("default"),
    ]);
    if (disposed) return;

    manifest.value = m;
    const lb = new CharacterLookBook(m);
    lb.nameBuilds(rosterIdx.summaries);
    lookBook.value = lb;
    bundledSummaries.value = [...rosterIdx.summaries];
    defaultTemplate.value = JSON.parse(JSON.stringify(defDoc)) as WrestlerDocument;

    await nextTick();
    if (!stageCanvas.value || disposed) return;

    stage = new CharacterStage(stageCanvas.value, m, {
      onPlaybackChange(snap) {
        Object.assign(playback, snap);
      },
    });
    stage.setOption("rotate", stageState.rotate);
    stage.setOption("playing", stageState.playing);
    stage.setOption("textured", stageState.textured);
    stage.setOption("model", stageState.model);
    stage.setOption("skeleton", stageState.skeleton);

    const startId = rosterIdx.wrestlers[0] ?? "default";
    await loadAndShowWrestler(startId, 0);
    if (!disposed) {
      void stage.setAnimation(CREATOR_PREVIEW_ANIMATIONS[0].fileId);
    }
  } catch (err) {
    if (!disposed) bootError.value = err instanceof Error ? err.message : String(err);
  }
});

onBeforeUnmount(() => {
  disposed = true;
  window.clearTimeout(previewDebounce);
  window.clearTimeout(toastTimer);
  document.removeEventListener("keydown", onSearchShortcut);
  stopMenuInput?.();
  audioLease?.release();
  stage?.dispose();
  stage = null;
});
</script>

<style scoped>
.booth-pill {
  padding: 0.14rem 0.44rem;
  background: rgba(12, 8, 30, 0.8);
  border: 1px solid rgba(208, 172, 255, 0.45);
  color: #e6d4ff;
  font-family: var(--vpg-font-pixel);
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
}

.booth-pill--name {
  border-color: rgba(182, 255, 116, 0.55);
  color: #c2ff7e;
}

.booth-pill--dim {
  color: #b4a2d6;
  border-color: rgba(208, 172, 255, 0.25);
}

.game-bar__label {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.game-bar__k {
  text-align: left;
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.move-slot__k {
  max-width: 11rem;
  overflow: hidden;
  text-overflow: ellipsis;
}

.game-bar__v {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  min-width: 0;
}

.val-text {
  max-width: 11.5rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.bar-slot {
  font-size: 0.85rem;
  opacity: 0.78;
}

.bar-tag {
  padding: 0.05rem 0.38rem;
  font-size: 0.72rem;
  letter-spacing: 0.06em;
  background: rgba(11, 14, 28, 0.72);
  color: var(--vpg-cfg-accent-lime);
  border: 1px solid rgba(182, 255, 116, 0.5);
  flex: none;
}

.bar-tag--edited {
  color: var(--vpg-cfg-accent-amber);
  border-color: rgba(255, 208, 137, 0.5);
}

.arrow-btn {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-size: 0.78rem;
  padding: 0.1rem 0.25rem;
  cursor: pointer;
  opacity: 0.85;
}

.arrow-btn:hover {
  opacity: 1;
}

.mini-swatch {
  width: 1rem;
  height: 1rem;
  border: 1px solid rgba(255, 255, 255, 0.6);
  flex: none;
}

.mini-swatch--default {
  background-image: repeating-linear-gradient(135deg, transparent 0 3px, rgba(255, 255, 255, 0.35) 3px 5px);
}

.inline-text {
  width: 11.5rem;
  padding: 0.18rem 0.4rem;
  border: 2px solid var(--vpg-cfg-text-active);
  background: #ffffff;
  color: var(--vpg-cfg-text-active);
  font-family: var(--vpg-font-pixel);
  font-size: 0.92rem;
  outline: none;
}

.layer-split-left {
  position: absolute;
  top: 6.2rem;
  left: 0;
  width: 58%;
  bottom: 2.6rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 0.5rem 3.2rem 1rem;
  z-index: 6;
}

.layer-split-left--center {
  justify-content: center;
  gap: 1.25rem;
}

.options-meta {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
}

.options-meta__name {
  font-family: var(--vpg-font-cfg-display);
  font-size: 1.2rem;
  color: #ffffff;
  letter-spacing: 0.08em;
  text-shadow: 2px 2px 0 rgba(5, 8, 18, 0.9);
}

.options-meta__sub {
  font-family: var(--vpg-font-pixel);
  font-size: 0.88rem;
  color: #b7d2ff;
  letter-spacing: 0.06em;
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.roster-toolbar {
  width: min(100%, 27rem);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  margin-bottom: 0.55rem;
}

.retro-search {
  flex: 1;
}

.retro-search__input {
  width: 100%;
  height: 2rem;
  padding: 0 0.65rem;
  border: 1px solid rgba(182, 210, 255, 0.45);
  background: rgba(14, 24, 52, 0.86);
  color: var(--vpg-cfg-text);
  font-family: var(--vpg-font-pixel);
  font-size: 0.88rem;
  letter-spacing: 0.06em;
  outline: none;
}

.retro-search__input:focus {
  border-color: var(--vpg-cfg-frame-border);
  box-shadow: 0 0 0 2px rgba(204, 168, 255, 0.35);
}

.roster-count {
  font-family: var(--vpg-font-pixel);
  font-size: 0.82rem;
  color: var(--vpg-cfg-accent-lime);
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.menu-stack {
  width: min(100%, 27rem);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.menu-stack--options {
  width: min(100%, 22.5rem);
  gap: 0.85rem;
}

.menu-stack--scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 0.25rem 0.65rem;
  scrollbar-color: var(--vpg-cfg-frame-border) rgba(15, 22, 46, 0.5);
}

.layer-appearance {
  position: absolute;
  top: 21%;
  bottom: 10%;
  left: 3.2%;
  right: 3.2%;
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  pointer-events: none;
  z-index: 8;
}

.app-col {
  width: clamp(13rem, 26vw, 22rem);
  display: flex;
  flex-direction: column;
  gap: 0.34rem;
  pointer-events: auto;
}

.layer-left-rail {
  position: absolute;
  top: 21%;
  bottom: 10%;
  left: 3.8%;
  width: clamp(18rem, 36vw, 29.5rem);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  z-index: 8;
}

.menu-stack--moves {
  width: clamp(17rem, 31vw, 25.5rem);
  gap: 0.32rem;
}

.menu-stack--moves-detail {
  width: clamp(18rem, 35vw, 29rem);
  gap: 0.32rem;
}

.menu-stack--rail {
  width: 100%;
  gap: 0.38rem;
}

.moves-counter {
  width: clamp(18rem, 35vw, 29rem);
  display: flex;
  justify-content: space-between;
  padding: 0.22rem 0.6rem;
  background: rgba(11, 16, 36, 0.86);
  border: 1px solid rgba(204, 168, 255, 0.45);
  color: #c8b6ff;
  font-family: var(--vpg-font-pixel);
  font-size: 0.82rem;
  letter-spacing: 0.08em;
}

.retro-note {
  margin: 0.35rem 0 0;
  padding: 0.4rem 0.65rem;
  background: rgba(12, 18, 40, 0.88);
  border-left: 3px solid var(--vpg-cfg-accent-lime);
  color: #d7f8b8;
  font-family: var(--vpg-font-pixel);
  font-size: 0.84rem;
  letter-spacing: 0.04em;
}

.layer-parameters {
  position: absolute;
  top: 13.5%;
  bottom: 9.8%;
  left: 3.2%;
  right: 3.2%;
  display: flex;
  justify-content: space-between;
  align-items: stretch;
  pointer-events: none;
  z-index: 8;
}

.param-budget {
  position: absolute;
  top: 0.15rem;
  left: 50%;
  transform: translateX(-50%);
  padding: 0.24rem 0.72rem;
  background: rgba(11, 16, 36, 0.9);
  border: 2px solid var(--vpg-cfg-accent-lime);
  color: var(--vpg-cfg-accent-lime);
  font-family: var(--vpg-font-pixel);
  font-size: 0.86rem;
  letter-spacing: 0.08em;
  white-space: nowrap;
  pointer-events: auto;
}

.param-budget--cap {
  border-color: var(--vpg-cfg-accent-amber);
  color: var(--vpg-cfg-accent-amber);
}

.param-col {
  width: clamp(13.5rem, 26vw, 22rem);
  display: flex;
  flex-direction: column;
  pointer-events: auto;
}

.param-col__heading {
  margin: 0 0 1.45rem;
  text-align: center;
  font-family: var(--vpg-font-pixel);
  font-size: clamp(1.15rem, 2.15vw, 1.55rem);
  font-weight: 400;
  letter-spacing: 0.1em;
  color: #f4f7ff;
  text-shadow: 2px 2px 0 rgba(5, 8, 18, 0.92), 0 0 12px rgba(0, 0, 0, 0.65);
  -webkit-font-smoothing: none;
}

.param-col__list {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.rig-readout {
  margin-top: 0.45rem;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 0.35rem;
}

.rig-readout > div {
  padding: 0.35rem 0.55rem;
  background: var(--vpg-cfg-panel-bg);
  border: 1px solid rgba(204, 168, 255, 0.4);
  display: flex;
  justify-content: space-between;
  font-family: var(--vpg-font-pixel);
  font-size: 0.82rem;
}

.rig-readout span {
  color: #9cb2dc;
}

.rig-readout strong {
  color: var(--vpg-cfg-accent-lime);
  font-weight: 400;
}

.caw-error {
  position: relative;
  z-index: 20;
  margin: auto;
  max-width: 28rem;
  padding: 1.5rem;
  background: var(--vpg-cfg-modal-bg);
  border: 4px solid var(--vpg-cfg-frame-border);
  display: grid;
  gap: 0.75rem;
}

@media (max-width: 900px) {
  .layer-split-left {
    width: 50%;
    padding: 0.5rem 1rem 1rem;
  }
  .app-col,
  .param-col {
    width: 34vw;
  }
}
</style>
