<!--
  Shared in-match cyber-HUD dialog frame guided by docs/ui/pause-menu.svg (variant="pause")
  and docs/ui/hud-menus.svg (variant="hud"). Keeps semantic <h1>, buttons, selects, and
  modal focus handling inside the host <section class="match-dialog">.
-->
<template>
  <div class="hud-dialog-shell" :class="`hud-dialog-shell--${variant}`">
    <!-- Pause Menu top SVG cap (exact geometry from docs/ui/pause-menu.svg) -->
    <svg
      v-if="variant === 'pause'"
      class="hud-dialog-cap hud-dialog-cap--pause-top"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="30 20 448 92"
      preserveAspectRatio="xMidYMin meet"
      aria-hidden="true"
    >
      <path :d="PAUSE_BG_PATH" fill="#041318" fill-opacity="0.88" />
      <path :d="PAUSE_BG_PATH" fill="#01fdff" fill-opacity="0.25" />
      <path :d="PAUSE_CROWN_PATH" fill="#01fdff" fill-opacity="0.45" />
      <path :d="PAUSE_FRAME_PATH" fill="#01fdff" />
      <text
        v-if="badge"
        class="hud-pause-badge"
        x="254.97284"
        y="32.103462"
      >{{ badge }}</text>
    </svg>

    <!-- Standard HUD Menu top SVG banner (exact geometry from docs/ui/hud-menus.svg) -->
    <svg
      v-else
      class="hud-dialog-cap hud-dialog-cap--hud-top"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="86 167 1751 224"
      preserveAspectRatio="xMidYMin meet"
      aria-hidden="true"
    >
      <path :d="HUD_BG_PATH" fill="#041418" fill-opacity="0.9" />
      <path :d="HUD_BG_PATH" fill="#006867" fill-opacity="0.25" />
      <path :d="HUD_FRAME_PATH" fill="#00fefc" />
    </svg>

    <!-- Dialog content (slotted <h1> is positioned into the SVG header region) -->
    <div class="hud-dialog-body" :class="`hud-dialog-body--${variant}`">
      <div v-if="variant === 'pause'" class="hud-dialog-content hud-dialog-content--pause">
        <slot />
      </div>
      <slot v-else />
    </div>

    <!-- Pause Menu bottom SVG cap (exact geometry from docs/ui/pause-menu.svg) -->
    <svg
      v-if="variant === 'pause'"
      class="hud-dialog-cap hud-dialog-cap--pause-bottom"
      xmlns="http://www.w3.org/2000/svg"
      viewBox="30 420 448 78"
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
    >
      <path :d="PAUSE_BG_PATH" fill="#041318" fill-opacity="0.88" />
      <path :d="PAUSE_BG_PATH" fill="#01fdff" fill-opacity="0.25" />
      <path :d="PAUSE_FRAME_PATH" fill="#01fdff" />
    </svg>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  variant?: "pause" | "hud";
  badge?: string;
}>(), {
  variant: "hud",
  badge: "CONTROLLER 1",
});

// Exact paths from docs/ui/pause-menu.svg
const PAUSE_FRAME_PATH =
  "m47.235 492.16c-0.1489 0.33506-3.6802-3.1691-7.3847-6.8573l-6.7355-6.7057-0.0384 1.6201c-0.02099 0.89108-0.0085 1.7662 0.02811 1.9447 0.03669 0.17861-0.03766 1.2741-0.16496 2.4345-0.16243 1.48-0.30406 1.9161-0.47442 1.4607-0.13358-0.35707-0.17553-0.76515-0.09325-0.90688 0.08233-0.14168-0.02007-0.4622-0.22757-0.71217-0.35597-0.42891-0.29186-20.553 0.13033-40.904 0.12073-5.8202-0.07361-7.8224-0.8491-8.7481-0.14207-0.1696-0.25834-0.74-0.25834-1.2676 0-0.93866 0.01384-0.94662 0.64921-0.37168 0.64326 0.58214 0.6492 0.56697 0.6492-1.661v-2.2486l5.5183-5.4896v-318.64l-2.9215-2.9079-2.9214-2.9079v-38.646l15.748-15.738h30.268l7.3811 7.6891 29.539 0.05398c16.246 0.0297 30.457-0.03803 31.579-0.15068l2.0405-0.20472-1.0122-1.5449h2.1099c1.8924 0 2.1647 0.08367 2.6416 0.81151 0.45837 0.69955 0.77322 0.81151 2.2821 0.81151h1.7504l-3.1529-5.0314-7.8332-0.18184-5.0829-8.1412c-2.7956-4.4777-5.1608-8.3442-5.256-8.5922-0.14646-0.38162 2.582-0.45104 17.729-0.45104h17.902l1.5616 1.4607 1.5616 1.4607h21.742l2.0974-2.5157c1.1536-1.3836 3.3256-4.0129 4.8268-5.8429l2.7294-3.3272 48.865 0.0051c26.876 0.0028 49.02 0.11228 49.21 0.24345 0.30937 0.21388 7.5388 8.772 9.0145 10.671l0.59512 0.76596h21.989l1.4401-1.4607 1.4401-1.4607h17.924c15.04 0 17.896 0.07154 17.753 0.44453-0.0939 0.2445-2.4831 4.1107-5.3096 8.5916l-5.139 8.1471-7.7261 0.18304-1.5765 2.5157c-1.3294 2.1214-1.4807 2.5157-0.96544 2.5157 0.33607 0 1.0505 0.08784 1.5876 0.19531 0.84402 0.16882 1.0573 0.05863 1.5713-0.8115 0.5725-0.96919 0.67735-1.0068 2.8045-1.0068h2.2097l-0.50602 0.77232c-0.39699 0.60587-0.41607 0.80527-0.0886 0.92524 0.22959 0.08416 14.568 0.11667 31.863 0.07239l31.446-0.0806 4.6418-4.6108h33.425l13.141 13.152v31.824l-4.2198 4.1823v335.99l4.5592 4.3389-0.0883 19.418-0.0883 19.418-13.628 13.639h-36.121l-2.5968-2.5968-2.5968-2.5968h-307.2l-3.7894 3.8982-3.7894 3.8982-28.727-0.0406c-15.8-0.0231-29.228-0.52725-29.377-0.19221zm370.86-9.4189c0.0997-0.0798-0.68836-0.93118-1.5297-1.7853l-1.5297-1.553 18.003-0.0517c9.9018-0.0284 18.86-0.0882 19.906-0.13268l1.9032-0.0807 9.9847-9.946 0.0835-20.944 0.0833-20.944 4.0576 3.8318v-332.16l-1.8759 1.8563c-1.0317 1.021-1.9812 1.8563-2.1099 1.8563-0.12876 0-0.23403-7.7069-0.23403-17.127v-17.127l-10.551-10.537-35.956-0.16784 1.5053-1.5935c0.8279-0.87644 1.5053-1.7171 1.5053-1.8681 0-0.15103-14.056-0.23735-31.235-0.19182l-31.235 0.08282-9.0294 14.445h-2.0671c-1.1369 0-2.0671-0.09299-2.0671-0.20666 0-0.1136 1.899-3.2288 4.2199-6.9224 2.3209-3.6937 4.2198-6.8873 4.2198-7.0969 0-0.23452-0.55392-0.38116-1.4398-0.38116h-1.4398l-12.779 20.45h-26.568l-3.1232-2.9214h-109.35l-2.8672 2.9214h-26.405l-12.779-20.45h-1.4206c-0.78136 0-1.482 0.10956-1.557 0.24344-0.0749 0.13391 1.606 3.0188 3.7356 6.4109 2.1296 3.3921 4.085 6.5692 4.3454 7.0601l0.47347 0.89267h-4.1504l-4.3036-6.8978c-2.367-3.7938-4.5323-7.0804-4.8118-7.3036-0.76346-0.60949-62.059-0.59301-62.059 0.01662 0 0.23233 0.68186 1.0722 1.5152 1.8665l1.5152 1.4441-36.301 0.16784-10.551 10.537v21.022c0 11.562-0.10527 21.022-0.23404 21.022-0.12871 0-1.0782-0.83534-2.1099-1.8563l-1.8759-1.8563v315.32l1.8759-1.8563c1.0317-1.021 1.9812-1.8563 2.1099-1.8563 0.12874 0 0.23404 11.428 0.23404 25.397v25.397l5.1087 5.1162 5.1087 5.1162h31.896c17.543 0 31.896 0.10452 31.896 0.23229 0 0.12784-0.68835 0.93115-1.5297 1.7853l-1.5297 1.553h151.66c83.412 0 151.56-0.15253 151.66-0.2323zm-80.477-417.55c6.5919-10.314 18.153-29.28 18.153-29.78 0-0.13531-45.647-0.24603-101.44-0.24603-71.832 0-101.44 0.10135-101.44 0.34732 0 0.19102 0.67695 1.4692 1.5043 2.8403 3.8204 6.3313 18.445 29.821 18.882 30.328 0.4649 0.53942 4.642 0.56449 81.17 0.4869l80.679-0.08183zm-222.05 424.76 2.4183-2.4345h4.2199l-4.8366 4.8691h-4.2199zm7.4659 0 2.4183-2.4345h4.2198l-4.8366 4.8691h-4.2198zm7.7905 0 2.4183-2.4345h4.2198l-4.8366 4.8691h-4.2198zm8.1151 0 2.4183-2.4345h4.2199l-4.8366 4.8691h-4.2198zm7.4659 0 2.4183-2.4345h4.2198l-4.8366 4.8691h-4.2198zm7.7905 0 2.4183-2.4345h4.2198l-4.8366 4.8691h-4.2198zm8.1151 0 2.4183-2.4345h4.2199l-4.8366 4.8691h-4.2199zm7.4659 0 2.4183-2.4345h4.2199l-4.8366 4.8691h-4.2199zm-82.716-442.15c-1.1925-1.2674-2.2169-2.436-2.2764-2.5968-0.05951-0.16086 0.7481-0.29248 1.7947-0.29248h1.9029l1.9576 2.0288c3.1721 3.2875 3.1411 3.1649 0.79971 3.1649h-2.0102zm7.6836 0.17011c-2.9415-3.0456-2.9446-3.0594-0.68975-3.0594h1.8907l2.3453 2.361c1.2899 1.2985 2.3453 2.4671 2.3453 2.5968 0 0.12971-0.86179 0.23582-1.9151 0.23582h-1.9151zm7.2629-0.22676c-1.2899-1.2986-2.3453-2.4671-2.3453-2.5968 0-0.12971 0.84357-0.23582 1.8746-0.23582h1.8746l2.3452 2.361c1.2899 1.2985 2.3453 2.4671 2.3453 2.5968 0 0.1297-0.84357 0.23582-1.8746 0.23582h-1.8746zm7.6091 0.21769c-2.8722-3.0756-2.867-3.0504-0.62998-3.0504h1.8907l2.3452 2.361c1.2899 1.2985 2.3452 2.4671 2.3452 2.5968 0 0.12971-0.88868 0.23582-1.9748 0.23582h-1.9749zm7.3227-0.21769c-1.2899-1.2986-2.3453-2.4671-2.3453-2.5968 0-0.12971 0.84414-0.23582 1.8758-0.23582 1.8758 0 1.8759 2.6e-5 3.8334 2.0288 3.1594 3.2743 3.1284 3.1649 0.89556 3.1649h-1.9143zm7.2704-0.04085c-1.1823-1.3211-2.1497-2.4896-2.1497-2.5968 0-0.10723 0.84449-0.19492 1.8766-0.19492 1.861 0 1.8916 0.01569 3.664 1.8665 0.98305 1.0266 2.0601 2.1951 2.3935 2.5968l0.60616 0.73037h-4.2409zm7.4387-0.11374-2.3984-2.5157 4.0835-0.1899 2.2349 2.31c1.2292 1.2705 2.2836 2.4453 2.3431 2.6107 0.0595 0.16536-0.78571 0.30068-1.8782 0.30068h-1.9864zm239.11 2.2108c0.0595-0.16771 1.1101-1.3363 2.3346-2.5968l2.2264-2.2919h1.9124c1.0518 0 1.9104 0.10956 1.9079 0.24346-5e-3 0.1339-1.014 1.3025-2.2479 2.5968l-2.2435 2.3534h-1.999c-1.107 0-1.9507-0.13608-1.8908-0.30491zm7.9173-0.42546c0.33341-0.40169 1.4105-1.5703 2.3935-2.5968 1.7724-1.8509 1.803-1.8665 3.664-1.8665 1.0321 0 1.8766 0.11323 1.8766 0.25158 0 0.13838-1.0625 1.307-2.361 2.5968l-2.361 2.3453h-3.8183zm6.9604 0.47879c0-0.13836 1.0624-1.3069 2.361-2.5968l2.361-2.3453h1.8588c1.0224 0 1.8588 0.11323 1.8588 0.25158 0 0.13838-1.0625 1.307-2.361 2.5968l-2.361 2.3453h-1.8588c-1.0224 0-1.8588-0.11323-1.8588-0.25158zm7.4659 0c0-0.13836 1.0705-1.315 2.379-2.6147l2.379-2.3631 3.844 0.19804-4.8165 5.0314h-1.8928c-1.041 0-1.8927-0.11323-1.8927-0.25158zm7.9714-0.47879c0.33339-0.40169 1.4105-1.5703 2.3935-2.5968 1.7724-1.8509 1.803-1.8665 3.664-1.8665 1.0322 0 1.8766 0.11323 1.8766 0.25158 0 0.13838-1.0625 1.307-2.361 2.5968l-2.361 2.3453h-3.8183zm6.9604 0.47879c0-0.13836 1.0625-1.3069 2.361-2.5968l2.361-2.3453h1.8772c1.8011 0 1.8592 0.02589 1.4306 0.6377-0.24566 0.35073-1.2744 1.5193-2.286 2.5968l-1.8394 1.9591h-1.9523c-1.0737 0-1.9522-0.11323-1.9522-0.25158zm7.52-0.04908c0.0595-0.16536 1.1079-1.3339 2.3297-2.5968l2.2216-2.2962h1.9172c1.0544 0 1.9131 0.10956 1.9081 0.24346-5e-3 0.13391-1.0108 1.3025-2.235 2.5968l-2.2258 2.3534h-2.012c-1.1065 0-1.9632-0.13531-1.9037-0.30068z";

const PAUSE_BG_PATH =
  "m118.38 53.955c-15.419 0.0037-30.743 0.16049-30.743 0.46534 0 0.23233 0.68187 1.0723 1.5152 1.8665l1.5152 1.4442-36.301 0.16796-5.2754 5.2678-5.2755 5.2685v21.022c0 11.562-0.10575 21.022-0.23457 21.022-0.12871 0-1.0782-0.83536-2.1099-1.8563l-1.8754-1.8563v315.32l1.8754-1.8563c1.0317-1.021 1.9812-1.8563 2.1099-1.8563 0.12874 0 0.23457 11.428 0.23457 25.396v25.396l5.1087 5.1163 5.1087 5.1163h31.896c17.543 0 31.896 0.1043 31.896 0.23204 0 0.12784-0.68853 0.93111-1.5298 1.7853l-1.5298 1.5533h151.66c83.412 0 151.66-0.1043 151.66-0.23205v-6.2e-4c0-0.12783-0.68853-0.93116-1.5298-1.7853l-1.5298-1.5526 18.004-0.0519c9.9018-0.0284 18.86-0.0882 19.907-0.13245l1.9026-0.0813 4.9927-4.973 4.9921-4.973 0.0837-20.943 0.0837-20.944 4.0576 3.8318v-332.16l-1.876 1.8563c-1.0317 1.021-1.9812 1.8563-2.1099 1.8563-0.12877 0-0.23396-7.7071-0.23396-17.127v-17.127l-10.552-10.536-35.956-0.16796 1.5051-1.5939c0.82792-0.87644 1.5058-1.7167 1.5058-1.8677 0-0.15103-14.056-0.23763-31.235-0.1921l-31.235 0.08305-9.0293 14.445h-2.0668c-1.1369 0-2.0668-0.09299-2.0668-0.20668 0-0.1136 1.899-3.2289 4.2199-6.9226 2.3209-3.6937 4.2199-6.8873 4.2199-7.0969 0-0.23452-0.55394-0.38102-1.4398-0.38102h-1.4398l-6.39 10.225-6.3894 10.225h-26.567l-1.5615-1.4607-1.5622-1.4607h-109.35l-1.4335 1.4607-1.4341 1.4607h-26.404l-12.779-20.45h-1.4208c-0.78136 0-1.4821 0.10956-1.5571 0.24344-0.0749 0.1339 1.6059 3.0188 3.7355 6.4109 2.1296 3.3921 4.085 6.5692 4.3454 7.0601l0.47359 0.89267h-4.1508l-4.3035-6.8978c-2.367-3.7938-4.5318-7.0804-4.8114-7.3036-0.38173-0.30475-15.897-0.45302-31.316-0.44887z";

const PAUSE_CROWN_PATH =
  "m254.33 35.171c-71.832 0-101.44 0.10146-101.44 0.34743 0 0.19102 0.67709 1.4692 1.5045 2.8403 3.8205 6.3312 18.445 29.821 18.882 30.328 0.46489 0.53942 4.6425 0.56449 81.17 0.48691l80.679-0.08183 2.4891-3.8952c6.5919-10.314 18.153-29.28 18.153-29.78 0-0.13531-45.648-0.246-101.44-0.246z";

// Exact paths from docs/ui/hud-menus.svg
const HUD_BG_PATH =
  "m108.6 389.81h1061.4l96.087-102.73h466.99l77.719 75.249v520.8h-1702.2z";

const HUD_FRAME_PATH =
  "m1391.8 167.64c0.4868 0.7822 71.368 71.537 71.368 71.537h41.454l-71.487-71.537zm77.268 0c0.4868 0.7822 71.371 71 71.371 71l41.454 0.53697-71.489-71.537zm-1382.7 0.19068v738h1750.2v-553.91s-93.639-91.409-93.575-91.328l-466.99-1.1419-96.087-91.624zm1144.2 1.0301c0.4867 0.78219 71.368 71.537 71.368 71.537h41.456l-71.489-71.537zm77.271 0c0.4867 0.78219 71.368 71 71.368 71l41.454 0.53697-71.487-71.537zm-41.82 118.21h466.99l77.72 75.248v520.8h-1702.2v-493.31h1061.4z";
</script>

<style scoped>
.hud-dialog-shell {
  position: relative;
  width: 100%;
  container-type: inline-size;
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  color: #ffffff;
  filter: drop-shadow(0 12px 32px rgba(0, 0, 0, 0.75));
}

.hud-dialog-cap {
  display: block;
  width: 100%;
  height: auto;
  pointer-events: none;
  user-select: none;
}

.hud-pause-badge {
  fill: #000000;
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-size: 7.5167px;
  text-anchor: middle;
}

/* Pause variant body joins seamlessly between top & bottom SVG caps at a fixed height */
.hud-dialog-body--pause {
  display: flex;
  flex-direction: column;
  margin-inline: 1.74% 1.56%;
  margin-top: -1px;
  margin-bottom: -1px;
  padding: 0.75rem 1.4rem 0.85rem;
  border-left: 2px solid #01fdff;
  border-right: 2px solid #01fdff;
  background:
    linear-gradient(rgba(1, 253, 255, 0.25), rgba(1, 253, 255, 0.25)),
    rgba(4, 19, 24, 0.88);
  height: min(68.75cqw, calc(100dvh - 14rem));
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #01fdff rgba(4, 19, 24, 0.6);
}

.hud-dialog-body--pause::-webkit-scrollbar {
  width: 8px;
}

.hud-dialog-body--pause::-webkit-scrollbar-track {
  background: rgba(4, 19, 24, 0.6);
}

.hud-dialog-body--pause::-webkit-scrollbar-thumb {
  background: rgba(1, 253, 255, 0.75);
  border: 1px solid #041318;
}

.hud-dialog-content--pause {
  margin: auto 0;
  width: 100%;
  box-sizing: border-box;
}

/* HUD dialog variant body joins seamlessly under top SVG banner */
.hud-dialog-body--hud {
  margin-top: -1px;
  padding: 1.05rem 1.35rem 1.25rem;
  border-left: clamp(4px, 1.3cqw, 8px) solid #00fefc;
  border-right: clamp(4px, 1.3cqw, 8px) solid #00fefc;
  border-bottom: clamp(4px, 1.3cqw, 8px) solid #00fefc;
  background:
    linear-gradient(rgba(0, 104, 103, 0.25), rgba(0, 104, 103, 0.25)),
    rgba(4, 20, 24, 0.9);
  max-height: calc(100dvh - 10rem);
  overflow-y: auto;
  scrollbar-color: #00fefc rgba(4, 20, 24, 0.6);
}

/* Pause variant <h1> pinned inside the top SVG trapezoid crown (#path18671) */
.hud-dialog-shell--pause :deep(h1) {
  position: absolute;
  top: 3.3cqw;
  left: 50%;
  transform: translateX(-50%);
  width: 41%;
  height: 7.7cqw;
  margin: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  text-align: center;
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-size: clamp(0.62rem, 2.7cqw, 0.92rem);
  font-weight: 400;
  line-height: 1.2;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  color: #fafd71;
  text-shadow:
    -1.5px -1.5px 0 #48cba6,
    1.5px -1.5px 0 #48cba6,
    -1.5px 1.5px 0 #48cba6,
    1.5px 1.5px 0 #48cba6,
    0 2px 3px rgba(0, 0, 0, 0.8);
  pointer-events: none;
}

/* HUD variant title pinned inside the solid #00fefc top-left header bar */
.hud-dialog-shell--hud :deep(h1),
.hud-dialog-shell--hud :deep(.modal__title),
.hud-dialog-shell--hud :deep(.modal__text) {
  position: absolute;
  top: 0.5cqw;
  left: 3.2%;
  width: 59%;
  height: 11.7cqw;
  margin: 0;
  display: flex;
  align-items: center;
  text-align: left;
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-size: clamp(0.55rem, 2.15cqw, 0.88rem);
  font-weight: 400;
  line-height: 1.25;
  text-transform: uppercase;
  color: #000000;
  text-shadow: none;
  pointer-events: none;
}

/* Typography & data lists inside both cyber-HUD dialogs */
.hud-dialog-shell :deep(p),
.hud-dialog-shell :deep(dl),
.hud-dialog-shell :deep(label) {
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-size: clamp(0.62rem, 1.5vw, 0.76rem);
  line-height: 1.65;
}

.hud-dialog-shell :deep(p) {
  color: #d8ffff;
  text-shadow: 0 1px 2px #000000;
}

.hud-dialog-shell :deep(dl) {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.55rem 1rem;
  margin: 0 0 1rem;
}

.hud-dialog-shell :deep(dt) {
  color: #7df9f8;
  text-transform: uppercase;
  text-shadow: 0 1px 2px #000000;
}

.hud-dialog-shell :deep(dd) {
  margin: 0;
  color: #ffffff;
  overflow-wrap: anywhere;
  text-shadow: 0 1px 2px #000000;
}

/* Menu choices & action buttons styled after pause-menu.svg */
.hud-dialog-shell :deep(.choices) {
  display: grid;
  gap: 0.55rem;
  padding: 0.35rem 0.45rem;
}

.hud-dialog-shell :deep(.dialog-actions) {
  display: flex;
  flex-wrap: wrap;
  gap: 0.7rem;
  margin-top: 1.15rem;
  padding: 0.25rem;
}

.hud-dialog-shell :deep(button) {
  position: relative;
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-size: clamp(0.66rem, 1.6vw, 0.84rem);
  line-height: 1.35;
  letter-spacing: 0.02em;
  text-transform: uppercase;
  color: #ffffff;
  text-shadow:
    -1.5px -1.5px 0 #000000,
    1.5px -1.5px 0 #000000,
    -1.5px 1.5px 0 #000000,
    1.5px 1.5px 0 #000000,
    0 2px 0 #000000;
  background: transparent;
  border: 2.5px solid transparent;
  padding: 0.55rem 0.8rem;
  cursor: pointer;
  transition: background-color 80ms ease, border-color 80ms ease;
}

.hud-dialog-shell--hud :deep(button) {
  background: rgba(0, 104, 103, 0.35);
  border-color: rgba(0, 254, 252, 0.55);
}

.hud-dialog-shell--hud :deep(.hud-toggle-message) {
  margin: 0.2rem 0 0.75rem;
  text-align: center;
}

.hud-dialog-shell--hud :deep(.hud-toggle-choices) {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1.15rem;
  padding: 1.35rem 0.75rem;
}

.hud-dialog-shell--hud :deep(.hud-toggle-slash) {
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-size: clamp(0.75rem, 1.8vw, 0.96rem);
  color: #ffffff;
  text-shadow: 0 2px 0 #000000;
  user-select: none;
}

.hud-dialog-shell--hud :deep(.hud-toggle-choices button) {
  background: transparent;
  border-color: transparent;
  min-width: 4.5rem;
  text-align: center;
}

.hud-dialog-shell :deep(button span) {
  color: #fafd71;
  font-size: 0.88em;
}

.hud-dialog-shell :deep(button:disabled) {
  color: rgba(255, 255, 255, 0.42);
  text-shadow: none;
  border-color: rgba(1, 253, 255, 0.2);
  background: rgba(0, 0, 0, 0.2);
  cursor: not-allowed;
}

/* Active / Focused / Hovered green bar + 4 yellow corner brackets from pause-menu.svg */
.hud-dialog-shell :deep(button:not(:disabled):hover),
.hud-dialog-shell :deep(button:not(:disabled):focus),
.hud-dialog-shell :deep(button:not(:disabled):focus-visible) {
  background: rgba(50, 242, 148, 0.45);
  border-color: #32f294;
  outline: none;
}

.hud-dialog-shell :deep(button:not(:disabled):hover::before),
.hud-dialog-shell :deep(button:not(:disabled):focus::before),
.hud-dialog-shell :deep(button:not(:disabled):focus-visible::before) {
  content: "";
  position: absolute;
  inset: -7px;
  pointer-events: none;
  background:
    linear-gradient(#fafd71, #fafd71) top left / 11px 2px no-repeat,
    linear-gradient(#fafd71, #fafd71) top left / 2px 11px no-repeat,
    linear-gradient(#fafd71, #fafd71) top right / 11px 2px no-repeat,
    linear-gradient(#fafd71, #fafd71) top right / 2px 11px no-repeat,
    linear-gradient(#fafd71, #fafd71) bottom left / 11px 2px no-repeat,
    linear-gradient(#fafd71, #fafd71) bottom left / 2px 11px no-repeat,
    linear-gradient(#fafd71, #fafd71) bottom right / 11px 2px no-repeat,
    linear-gradient(#fafd71, #fafd71) bottom right / 2px 11px no-repeat;
}

/* Select inputs & field rows */
.hud-dialog-shell :deep(.field),
.hud-dialog-shell :deep(.device-select) {
  display: grid;
  gap: 0.45rem;
  padding: 0.35rem 0.75rem;
  color: #ffffff;
  text-transform: uppercase;
  text-shadow:
    -1.5px -1.5px 0 #000000,
    1.5px -1.5px 0 #000000,
    -1.5px 1.5px 0 #000000,
    1.5px 1.5px 0 #000000;
}

.hud-dialog-shell :deep(select) {
  font-family: "Press Start 2P", var(--vpg-font-pixel, monospace);
  font-size: clamp(0.6rem, 1.4vw, 0.74rem);
  color: #fafd71;
  background: rgba(4, 22, 28, 0.94);
  border: 2px solid #01fdff;
  padding: 0.5rem 0.65rem;
  cursor: pointer;
}

.hud-dialog-shell :deep(select:focus),
.hud-dialog-shell :deep(select:focus-visible),
.hud-dialog-shell :deep(select:hover:not(:disabled)) {
  border-color: #32f294;
  background: rgba(14, 62, 52, 0.9);
  outline: 2px solid #fafd71;
  outline-offset: 2px;
}

.hud-dialog-shell :deep(option) {
  background: #061b22;
  color: #ffffff;
}

.hud-dialog-shell :deep(.rejoin-slot) {
  border: 2px solid rgba(1, 253, 255, 0.55);
  background: rgba(0, 62, 70, 0.35);
  padding: 0.6rem;
}

.hud-dialog-shell :deep(.save-failure) {
  border: 2px solid #ff6b6b;
  background: rgba(88, 16, 16, 0.7);
  color: #ffe2d2;
  padding: 0.65rem 0.8rem;
}

.hud-dialog-shell :deep(.diagnostic) {
  color: #fafd71;
}
</style>
