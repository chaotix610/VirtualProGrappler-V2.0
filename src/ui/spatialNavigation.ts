export type NavigationDirection = "up" | "down" | "left" | "right";

export interface NavigationTarget {
  id: string;
  x: number;
  y: number;
}

/** Find the closest option in a direction, preferring options aligned with it. */
export interface NavigationBox {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export interface SpatialOptions {
  wrapVertical?: boolean;
}

interface ResolvedBox extends NavigationBox {
  cx: number;
  cy: number;
  w: number;
  h: number;
}

function toResolvedBox(box: NavigationBox): ResolvedBox {
  const w = Math.max(0, box.right - box.left);
  const h = Math.max(0, box.bottom - box.top);
  return {
    ...box,
    cx: (box.left + box.right) / 2,
    cy: (box.top + box.bottom) / 2,
    w,
    h,
  };
}

/** Find the closest bounding box strictly in a 2D direction, optionally wrapping vertically across multi-row menus. */
export function nextSpatialTarget(
  boxes: readonly NavigationBox[],
  currentId: string,
  direction: NavigationDirection,
  options?: SpatialOptions,
): string | null {
  const resolved = boxes.map(toResolvedBox);
  const current = resolved.find((box) => box.id === currentId);
  if (!current) return null;

  const vertical = direction === "up" || direction === "down";
  if (vertical) {
    let bestId: string | null = null;
    let bestScore = Infinity;
    let hasOpposite = false;

    for (const candidate of resolved) {
      if (candidate.id === current.id) continue;
      const overlapY = Math.min(current.bottom, candidate.bottom) - Math.max(current.top, candidate.top);
      const minH = Math.max(1, Math.min(current.h, candidate.h));
      const strictlyForward = direction === "down"
        ? candidate.cy > current.cy + 1 && candidate.top >= current.top + 1 && overlapY < minH * 0.5
        : candidate.cy < current.cy - 1 && candidate.bottom <= current.bottom - 1 && overlapY < minH * 0.5;
      const strictlyOpposite = direction === "down"
        ? candidate.cy < current.cy - 1 && candidate.bottom <= current.bottom - 1 && overlapY < minH * 0.5
        : candidate.cy > current.cy + 1 && candidate.top >= current.top + 1 && overlapY < minH * 0.5;
      if (strictlyOpposite) hasOpposite = true;
      if (!strictlyForward) continue;

      const edgeForward = Math.max(0, direction === "down" ? candidate.top - current.bottom : current.top - candidate.bottom);
      const edgeSideways = Math.max(0, current.left - candidate.right, candidate.left - current.right);
      const score = edgeForward + edgeSideways * 4 + Math.abs(candidate.cx - current.cx) * 0.25 + Math.abs(candidate.cy - current.cy) * 0.05;
      if (score < bestScore) {
        bestScore = score;
        bestId = candidate.id;
      }
    }

    if (bestId !== null) return bestId;
    if (!options?.wrapVertical || !hasOpposite) return null;

    let wrapId: string | null = null;
    let wrapScore = Infinity;
    const minY = Math.min(...resolved.map((b) => b.top));
    const maxY = Math.max(...resolved.map((b) => b.bottom));
    for (const candidate of resolved) {
      if (candidate.id === current.id) continue;
      const bandDist = direction === "down" ? candidate.top - minY : maxY - candidate.bottom;
      const score = bandDist * 4 + Math.abs(candidate.cx - current.cx);
      if (score < wrapScore) {
        wrapScore = score;
        wrapId = candidate.id;
      }
    }
    return wrapId;
  }

  let bestSameRowId: string | null = null;
  let bestSameRowScore = Infinity;
  let bestColId: string | null = null;
  let bestColScore = Infinity;

  for (const candidate of resolved) {
    if (candidate.id === current.id) continue;
    const overlapX = Math.min(current.right, candidate.right) - Math.max(current.left, candidate.left);
    const minW = Math.max(1, Math.min(current.w, candidate.w));
    const strictlyForward = direction === "right"
      ? candidate.cx > current.cx + 1 && candidate.left >= current.left + 1 && overlapX < minW * 0.5
      : candidate.cx < current.cx - 1 && candidate.right <= current.right - 1 && overlapX < minW * 0.5;
    if (!strictlyForward) continue;

    const edgeForward = Math.max(0, direction === "right" ? candidate.left - current.right : current.left - candidate.right);
    const edgeSideways = Math.max(0, current.top - candidate.bottom, candidate.top - current.bottom);
    const rowTol = Math.max(8, Math.min(current.h, candidate.h) * 0.35);

    if (edgeSideways <= rowTol) {
      const score = edgeForward + edgeSideways * 4 + Math.abs(candidate.cy - current.cy) * 0.25;
      if (score < bestSameRowScore) {
        bestSameRowScore = score;
        bestSameRowId = candidate.id;
      }
    } else if (edgeSideways <= Math.max(48, Math.max(current.h, candidate.h) * 1.35)
      && edgeForward <= Math.max(220, Math.max(current.w, candidate.w) * 1.1)) {
      const score = edgeForward + edgeSideways * 4 + Math.abs(candidate.cy - current.cy) * 0.25;
      if (score < bestColScore) {
        bestColScore = score;
        bestColId = candidate.id;
      }
    }
  }

  return bestSameRowId ?? bestColId;
}

/** Resolve the next spatial DOM element using live bounding rects, with a zero-rect linear fallback for headless DOM tests. */
export function nextSpatialElement<T extends HTMLElement>(
  elements: readonly T[],
  current: HTMLElement | null | undefined,
  direction: NavigationDirection,
  options?: SpatialOptions,
): T | null {
  if (!elements.length) return null;
  const currentIndex = current ? elements.indexOf(current as T) : -1;
  if (currentIndex < 0) {
    return direction === "up" || direction === "left" ? elements[elements.length - 1] : elements[0];
  }

  const rects = elements.map((el) => el.getBoundingClientRect());
  if (rects.every((r) => r.width === 0 && r.height === 0)) {
    const step = direction === "down" || direction === "right" ? 1 : -1;
    return elements[(currentIndex + step + elements.length) % elements.length] ?? null;
  }

  const boxes: NavigationBox[] = rects.map((r, index) => ({
    id: String(index),
    left: r.left,
    right: r.right,
    top: r.top,
    bottom: r.bottom,
  }));
  const nextId = nextSpatialTarget(boxes, String(currentIndex), direction, options);
  return nextId === null ? null : elements[Number(nextId)] ?? null;
}

export function nextNavigationTarget(
  targets: readonly NavigationTarget[],
  currentId: string,
  direction: NavigationDirection,
): string | null {
  const current = targets.find((target) => target.id === currentId);
  if (!current) return null;

  const horizontal = direction === "left" || direction === "right";
  const sign = direction === "left" || direction === "up" ? -1 : 1;
  let next: string | null = null;
  let bestScore = Infinity;

  for (const target of targets) {
    const dx = target.x - current.x;
    const dy = target.y - current.y;
    const forward = sign * (horizontal ? dx : dy);
    if (forward <= 1) continue;

    const sideways = Math.abs(horizontal ? dy : dx);
    const score = Math.hypot(forward, sideways) + sideways * 2;
    if (score < bestScore) {
      bestScore = score;
      next = target.id;
    }
  }

  return next;
}
