export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type CardColor = 'red' | 'black';
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13;

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'] as const;

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
  color: CardColor;
  faceUp: boolean;
}

export type PileType = 'stock' | 'waste' | 'foundation' | 'tableau';

export interface PileRef {
  type: PileType;
  index: number; // 0 for stock/waste, 0..3 for foundation, 0..6 for tableau
  cardIndex?: number; // index inside pile when referring to a specific card
}

export type GamePhase = 'title' | 'playing' | 'paused' | 'victory';
export type LayoutMode = 'landscape' | 'portrait';

export interface MovePlan {
  type: 'move' | 'stock';
  from: PileRef;
  to: PileRef;
  cardCount: number;
  cardId?: string;
}

export interface MoveResult {
  moved: boolean;
  cardsMoved: Card[];
  from: PileRef;
  to: PileRef;
  scoreDelta: number;
  flippedCard: Card | null;
  flippedColumn: number | null;
  recycled: boolean;
  won: boolean;
}

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutMetrics {
  width: number;
  height: number;
  mode: LayoutMode;
  cardW: number;
  cardH: number;
  radius: number;
  colGap: number;
  boardLeft: number;
  boardWidth: number;
  topRowY: number;
  tableauY: number;
  stockRect: Rect;
  wasteRect: Rect;
  foundationRects: Rect[];
  tableauColX: number[];
  defaultFaceDownStep: number;
  defaultFaceUpStep: number;
  bottomLimitY: number;
}

export interface HintClientCoords {
  type: 'move' | 'stock';
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
}

export interface GameDebugSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  moves: number;
  foundationCount: number;
  stockCount: number;
  wasteCount: number;
  canAutoComplete: boolean;
  stockClientPos: Point;
  hintMove: HintClientCoords | null;
  pausedByHost: boolean;
  layoutMode: LayoutMode;
}

declare global {
  interface Window {
    __gameDebug?: () => GameDebugSnapshot;
  }
}

export function suitColor(suit: Suit): CardColor {
  return suit === 'hearts' || suit === 'diamonds' ? 'red' : 'black';
}

export function rankLabel(rank: Rank): string {
  switch (rank) {
    case 1:
      return 'A';
    case 11:
      return 'J';
    case 12:
      return 'Q';
    case 13:
      return 'K';
    default:
      return String(rank);
  }
}
