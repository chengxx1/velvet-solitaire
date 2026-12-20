import { SolitaireEngine } from './solitaireEngine';
import { Card, LayoutMetrics, LayoutMode, PileRef, Point, Rect } from './types';

export function computeLayout(width: number, height: number): LayoutMetrics {
  const safeW = Math.max(320, Math.floor(width));
  const safeH = Math.max(360, Math.floor(height));
  const mode: LayoutMode = safeW < 680 ? 'portrait' : 'landscape';

  let colGap: number;
  let cardW: number;
  let cardH: number;
  let topRowY: number;
  let rowGap: number;

  if (mode === 'portrait') {
    const sidePad = Math.max(6, Math.floor(safeW * 0.018));
    colGap = Math.max(4, Math.floor(safeW * 0.011));
    const maxByWidth = Math.floor((safeW - sidePad * 2 - colGap * 6) / 7);
    const maxByHeight = Math.floor((safeH - 48) / (1.44 * 4.3));
    cardW = Math.max(40, Math.min(maxByWidth, maxByHeight, 92));
    cardH = Math.round(cardW * 1.44);
    topRowY = Math.max(12, Math.round(safeH * 0.02));
    rowGap = Math.max(14, Math.round(cardH * 0.22));
  } else {
    const maxBoardW = Math.min(safeW - 56, 940);
    colGap = Math.max(12, Math.min(20, Math.round(maxBoardW * 0.02)));
    const maxByWidth = Math.floor((maxBoardW - colGap * 6) / 7);
    const maxByHeight = Math.floor((safeH - 54) / (1.4 * 4.1));
    cardW = Math.max(66, Math.min(maxByWidth, maxByHeight, 110));
    cardH = Math.round(cardW * 1.4);
    topRowY = Math.max(16, Math.round(safeH * 0.03));
    rowGap = Math.max(18, Math.round(cardH * 0.16));
  }

  const boardWidth = cardW * 7 + colGap * 6;
  const boardLeft = Math.floor((safeW - boardWidth) * 0.5);
  const tableauColX: number[] = [];
  for (let c = 0; c < 7; c++) {
    tableauColX.push(boardLeft + c * (cardW + colGap));
  }

  const stockRect: Rect = { x: tableauColX[0], y: topRowY, w: cardW, h: cardH };
  const wasteRect: Rect = { x: tableauColX[1], y: topRowY, w: cardW, h: cardH };
  const foundationRects: Rect[] = [
    { x: tableauColX[3], y: topRowY, w: cardW, h: cardH },
    { x: tableauColX[4], y: topRowY, w: cardW, h: cardH },
    { x: tableauColX[5], y: topRowY, w: cardW, h: cardH },
    { x: tableauColX[6], y: topRowY, w: cardW, h: cardH },
  ];

  const tableauY = topRowY + cardH + rowGap;
  const radius = Math.max(4.5, Math.min(10, Math.round(cardW * 0.085 * 10) / 10));

  // Generous face-up step so stacked top rank+suit corner indices stay 100% legible
  const defaultFaceDownStep =
    mode === 'portrait'
      ? Math.max(9, Math.round(cardH * 0.155))
      : Math.max(12, Math.round(cardH * 0.125));
  const defaultFaceUpStep =
    mode === 'portrait'
      ? Math.max(23, Math.round(cardH * 0.345))
      : Math.max(26, Math.round(cardH * 0.235));

  const bottomLimitY = safeH - (mode === 'portrait' ? 14 : 16);

  return {
    width: safeW,
    height: safeH,
    mode,
    cardW,
    cardH,
    radius,
    colGap,
    boardLeft,
    boardWidth,
    topRowY,
    tableauY,
    stockRect,
    wasteRect,
    foundationRects,
    tableauColX,
    defaultFaceDownStep,
    defaultFaceUpStep,
    bottomLimitY,
  };
}

export function getTableauCardRects(layout: LayoutMetrics, col: Card[], colIdx: number): Rect[] {
  const x = layout.tableauColX[colIdx];
  const n = col.length;
  if (n === 0) return [];

  let faceDownCount = 0;
  let faceUpCount = 0;
  for (let i = 0; i < n - 1; i++) {
    if (col[i].faceUp) faceUpCount++;
    else faceDownCount++;
  }

  let downStep = layout.defaultFaceDownStep;
  let upStep = layout.defaultFaceUpStep;
  const maxStackSpan = Math.max(40, layout.bottomLimitY - layout.tableauY - layout.cardH);
  const rawSpan = faceDownCount * downStep + faceUpCount * upStep;

  if (rawSpan > maxStackSpan && rawSpan > 0) {
    // First compress face-down steps gently, then scale face-up if still needed
    const minDown = Math.max(5, Math.round(downStep * 0.45));
    const downNeeded = faceDownCount * minDown;
    const remForUp = maxStackSpan - downNeeded;
    if (faceUpCount > 0 && remForUp >= faceUpCount * Math.max(14, upStep * 0.55)) {
      downStep = faceDownCount > 0 ? Math.max(minDown, (maxStackSpan - faceUpCount * upStep) / faceDownCount) : minDown;
      if (faceDownCount * downStep + faceUpCount * upStep > maxStackSpan) {
        downStep = minDown;
        upStep = remForUp / faceUpCount;
      }
    } else {
      const ratio = maxStackSpan / rawSpan;
      downStep = Math.max(4, downStep * ratio);
      upStep = Math.max(12, upStep * ratio);
    }
  }

  const rects: Rect[] = [];
  let y = layout.tableauY;
  for (let i = 0; i < n; i++) {
    rects.push({ x, y, w: layout.cardW, h: layout.cardH });
    if (i < n - 1) {
      y += col[i].faceUp ? upStep : downStep;
    }
  }
  return rects;
}

export function getTableauEmptyRect(layout: LayoutMetrics, colIdx: number): Rect {
  return {
    x: layout.tableauColX[colIdx],
    y: layout.tableauY,
    w: layout.cardW,
    h: layout.cardH,
  };
}

export function getPileCardRect(
  layout: LayoutMetrics,
  engine: SolitaireEngine,
  ref: PileRef,
): Rect {
  if (ref.type === 'stock') return layout.stockRect;
  if (ref.type === 'waste') return layout.wasteRect;
  if (ref.type === 'foundation') {
    return layout.foundationRects[ref.index] ?? layout.foundationRects[0];
  }
  const col = engine.tableau[ref.index];
  if (!col || col.length === 0) {
    return getTableauEmptyRect(layout, ref.index);
  }
  const rects = getTableauCardRects(layout, col, ref.index);
  const idx = ref.cardIndex !== undefined ? Math.max(0, Math.min(col.length - 1, ref.cardIndex)) : col.length - 1;
  return rects[idx];
}

/**
 * Returns the exact target position where a newly arriving card would land on `to`.
 */
export function getDestinationLandingRect(
  layout: LayoutMetrics,
  engine: SolitaireEngine,
  to: PileRef,
): Rect {
  if (to.type === 'stock') return layout.stockRect;
  if (to.type === 'waste') return layout.wasteRect;
  if (to.type === 'foundation') {
    return layout.foundationRects[to.index] ?? layout.foundationRects[0];
  }
  const col = engine.tableau[to.index];
  if (col.length === 0) {
    return getTableauEmptyRect(layout, to.index);
  }
  const rects = getTableauCardRects(layout, col, to.index);
  const last = rects[rects.length - 1];
  const nextY = Math.min(
    layout.bottomLimitY - layout.cardH,
    last.y + (col[col.length - 1].faceUp ? layout.defaultFaceUpStep : layout.defaultFaceDownStep),
  );
  return { x: last.x, y: nextY, w: layout.cardW, h: layout.cardH };
}

/**
 * Returns the exact clickable local canvas center of the visible exposed area of `ref`.
 */
export function getClickableCenter(
  layout: LayoutMetrics,
  engine: SolitaireEngine,
  ref: PileRef,
): Point {
  if (ref.type === 'stock') {
    return {
      x: layout.stockRect.x + layout.stockRect.w * 0.5,
      y: layout.stockRect.y + layout.stockRect.h * 0.5,
    };
  }
  if (ref.type === 'waste') {
    return {
      x: layout.wasteRect.x + layout.wasteRect.w * 0.5,
      y: layout.wasteRect.y + layout.wasteRect.h * 0.5,
    };
  }
  if (ref.type === 'foundation') {
    const r = layout.foundationRects[ref.index];
    return { x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 };
  }
  const col = engine.tableau[ref.index];
  if (col.length === 0) {
    const r = getTableauEmptyRect(layout, ref.index);
    return { x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 };
  }
  const rects = getTableauCardRects(layout, col, ref.index);
  const idx =
    ref.cardIndex !== undefined
      ? Math.max(0, Math.min(col.length - 1, ref.cardIndex))
      : col.length - 1;
  const rect = rects[idx];
  if (idx < col.length - 1) {
    const visibleHeight = Math.max(8, rects[idx + 1].y - rect.y);
    return {
      x: rect.x + rect.w * 0.5,
      y: rect.y + visibleHeight * 0.5,
    };
  }
  return {
    x: rect.x + rect.w * 0.5,
    y: rect.y + rect.h * 0.5,
  };
}

export function pointInRect(x: number, y: number, r: Rect, pad = 0): boolean {
  return x >= r.x - pad && x <= r.x + r.w + pad && y >= r.y - pad && y <= r.y + r.h + pad;
}

export function rectOverlapArea(a: Rect, b: Rect): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

export function hitTestBoard(
  x: number,
  y: number,
  layout: LayoutMetrics,
  engine: SolitaireEngine,
): PileRef | null {
  const pad = layout.mode === 'portrait' ? 3 : 2;

  // 1. Stock pile
  if (pointInRect(x, y, layout.stockRect, pad)) {
    return { type: 'stock', index: 0 };
  }

  // 2. Waste pile
  if (engine.waste.length > 0 && pointInRect(x, y, layout.wasteRect, pad)) {
    return { type: 'waste', index: 0, cardIndex: engine.waste.length - 1 };
  }

  // 3. Foundations
  for (let f = 0; f < 4; f++) {
    if (pointInRect(x, y, layout.foundationRects[f], pad)) {
      if (engine.foundations[f].length > 0) {
        return { type: 'foundation', index: f, cardIndex: engine.foundations[f].length - 1 };
      }
      return null;
    }
  }

  // 4. Tableau columns (check top card down to bottom card so front-most visible card wins)
  for (let c = 0; c < 7; c++) {
    const col = engine.tableau[c];
    if (col.length === 0) continue;
    const rects = getTableauCardRects(layout, col, c);
    for (let i = col.length - 1; i >= 0; i--) {
      if (pointInRect(x, y, rects[i], pad)) {
        if (col[i].faceUp) {
          return { type: 'tableau', index: c, cardIndex: i };
        }
        return null;
      }
    }
  }

  return null;
}

/**
 * Finds the best legal drop target overlapping the dragged card's bounding rectangle.
 */
export function findBestDropTarget(
  dragRect: Rect,
  from: PileRef,
  cardCount: number,
  layout: LayoutMetrics,
  engine: SolitaireEngine,
): PileRef | null {
  let bestTarget: PileRef | null = null;
  let bestScore = 0;

  // Check Foundations first (slightly generous hit area for effortless snapping)
  if (cardCount === 1) {
    for (let f = 0; f < 4; f++) {
      const target: PileRef = { type: 'foundation', index: f };
      if (!engine.isLegalMove(from, target)) continue;
      const expanded: Rect = {
        x: layout.foundationRects[f].x - 8,
        y: layout.foundationRects[f].y - 8,
        w: layout.foundationRects[f].w + 16,
        h: layout.foundationRects[f].h + 16,
      };
      const overlap = rectOverlapArea(dragRect, expanded);
      if (overlap > bestScore) {
        bestScore = overlap;
        bestTarget = target;
      }
    }
  }

  // Check Tableau columns
  for (let c = 0; c < 7; c++) {
    if (from.type === 'tableau' && from.index === c) continue;
    const target: PileRef = { type: 'tableau', index: c };
    if (!engine.isLegalMove(from, target)) continue;

    const col = engine.tableau[c];
    let targetRect: Rect;
    if (col.length === 0) {
      targetRect = getTableauEmptyRect(layout, c);
    } else {
      const rects = getTableauCardRects(layout, col, c);
      const last = rects[rects.length - 1];
      targetRect = {
        x: last.x,
        y: last.y,
        w: last.w,
        h: Math.max(last.h, layout.bottomLimitY - last.y),
      };
    }

    const expanded: Rect = {
      x: targetRect.x - 6,
      y: targetRect.y - 8,
      w: targetRect.w + 12,
      h: targetRect.h + 16,
    };
    const overlap = rectOverlapArea(dragRect, expanded);
    if (overlap > bestScore) {
      bestScore = overlap;
      bestTarget = target;
    }
  }

  return bestScore > 40 ? bestTarget : null;
}
