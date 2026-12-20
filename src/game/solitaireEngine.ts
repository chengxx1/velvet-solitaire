import {
  Card,
  MovePlan,
  MoveResult,
  PileRef,
  Rank,
  SUITS,
  Suit,
  suitColor,
} from './types';

interface UndoSnapshot {
  stock: Card[];
  waste: Card[];
  foundations: Card[][];
  tableau: Card[][];
  score: number;
  moves: number;
  won: boolean;
}

export class SolitaireEngine {
  public stock: Card[] = [];
  public waste: Card[] = [];
  public foundations: Card[][] = [[], [], [], []];
  public tableau: Card[][] = [[], [], [], [], [], [], []];

  public score = 0;
  public moves = 0;
  public won = false;
  public dealNumber = 0;

  private undoStack: UndoSnapshot[] = [];

  constructor() {
    this.newDeal();
  }

  public get foundationCount(): number {
    return (
      this.foundations[0].length +
      this.foundations[1].length +
      this.foundations[2].length +
      this.foundations[3].length
    );
  }

  public get canUndo(): boolean {
    return this.undoStack.length > 0 && !this.won;
  }

  public get allTableauFaceUp(): boolean {
    for (let c = 0; c < 7; c++) {
      const col = this.tableau[c];
      for (let i = 0; i < col.length; i++) {
        if (!col[i].faceUp) return false;
      }
    }
    return true;
  }

  public get canAutoComplete(): boolean {
    return (
      !this.won &&
      this.stock.length === 0 &&
      this.waste.length === 0 &&
      this.foundationCount < 52 &&
      this.allTableauFaceUp
    );
  }

  private createFreshDeck(): Card[] {
    const deck: Card[] = [];
    for (const suit of SUITS) {
      for (let r = 1; r <= 13; r++) {
        const rank = r as Rank;
        deck.push({
          id: `${suit}-${rank}`,
          suit,
          rank,
          color: suitColor(suit),
          faceUp: false,
        });
      }
    }
    return deck;
  }

  private cloneCards(cards: Card[]): Card[] {
    return cards.map((c) => ({ ...c }));
  }

  private takeSnapshot(): UndoSnapshot {
    return {
      stock: this.cloneCards(this.stock),
      waste: this.cloneCards(this.waste),
      foundations: this.foundations.map((f) => this.cloneCards(f)),
      tableau: this.tableau.map((t) => this.cloneCards(t)),
      score: this.score,
      moves: this.moves,
      won: this.won,
    };
  }

  private mulberry32(seed: number): () => number {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  private shuffleWithRng<T>(arr: T[], rng: () => number): T[] {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  /**
   * Constructs a friendly candidate Klondike deal that guarantees:
   * - At least 1 Ace visible face-up on Tableau (immediate +10/+15 opening Foundation play!)
   * - At least 1 immediate Tableau-to-Tableau build move on the opening board.
   */
  private buildFriendlyCandidate(seed: number): {
    stock: Card[];
    tableau: Card[][];
  } {
    const rng = this.mulberry32(seed);
    const deck = this.shuffleWithRng(this.createFreshDeck(), rng);

    // Pull out a chosen Ace to place face-up on one of columns 1..5 so opening tap is rewarding
    const aceIdx = deck.findIndex((c) => c.rank === 1);
    const [openingAce] = deck.splice(aceIdx, 1);

    // Pull out a matching alternating-color pair (e.g. rank r and r+1) for an opening tableau move
    const targetRank = (3 + Math.floor(rng() * 8)) as Rank; // 3..10
    const childIdx = deck.findIndex((c) => c.rank === targetRank);
    const [childCard] = deck.splice(childIdx, 1);
    const parentIdx = deck.findIndex(
      (c) => c.rank === targetRank + 1 && c.color !== childCard.color,
    );
    const [parentCard] = deck.splice(parentIdx, 1);

    // Choose 3 distinct tableau columns for the guaranteed opening cards
    const aceCol = 1 + Math.floor(rng() * 4); // cols 1..4 (reveals a face-down card on move 1!)
    const otherCols = [0, 1, 2, 3, 4, 5, 6].filter((c) => c !== aceCol);
    const shuffledCols = this.shuffleWithRng(otherCols, rng);
    const childCol = shuffledCols[0];
    const parentCol = shuffledCols[1];

    // Remaining 49 cards fill face-down slots + other 4 face-up slots + 24 stock cards
    const tableau: Card[][] = [[], [], [], [], [], [], []];
    let cursor = 0;

    for (let col = 0; col < 7; col++) {
      // Face-down cards
      for (let row = 0; row < col; row++) {
        const c = { ...deck[cursor++], faceUp: false };
        tableau[col].push(c);
      }
      // Face-up top card
      let topCard: Card;
      if (col === aceCol) {
        topCard = { ...openingAce, faceUp: true };
      } else if (col === childCol) {
        topCard = { ...childCard, faceUp: true };
      } else if (col === parentCol) {
        topCard = { ...parentCard, faceUp: true };
      } else {
        topCard = { ...deck[cursor++], faceUp: true };
      }
      tableau[col].push(topCard);
    }

    const stock: Card[] = [];
    while (cursor < deck.length) {
      stock.push({ ...deck[cursor++], faceUp: false });
    }

    return { stock, tableau };
  }

  /**
   * Fast heuristic solver to verify that a candidate deal is genuinely winnable.
   * Executes in < 0.5 ms per candidate.
   */
  private isCandidateWinnable(candidate: { stock: Card[]; tableau: Card[][] }): boolean {
    const stock = this.cloneCards(candidate.stock);
    const waste: Card[] = [];
    const foundations: Card[][] = [[], [], [], []];
    const tableau = candidate.tableau.map((col) => this.cloneCards(col));

    const canFoundation = (card: Card): number => {
      for (let f = 0; f < 4; f++) {
        const pile = foundations[f];
        if (pile.length === 0) {
          if (card.rank === 1) return f;
        } else {
          const top = pile[pile.length - 1];
          if (top.suit === card.suit && card.rank === top.rank + 1) return f;
        }
      }
      return -1;
    };

    const canTab = (card: Card, colIdx: number): boolean => {
      const col = tableau[colIdx];
      if (col.length === 0) return card.rank === 13;
      const top = col[col.length - 1];
      return top.faceUp && top.color !== card.color && card.rank === top.rank - 1;
    };

    const flipExposed = (colIdx: number) => {
      const col = tableau[colIdx];
      if (col.length > 0 && !col[col.length - 1].faceUp) {
        col[col.length - 1].faceUp = true;
      }
    };

    const minFoundationRank = (): number => {
      let minR = 13;
      for (let f = 0; f < 4; f++) {
        const len = foundations[f].length;
        if (len < minR) minR = len;
      }
      return minR;
    };

    let stagnantCycles = 0;
    let totalSteps = 0;

    while (totalSteps < 420 && stagnantCycles < 3) {
      totalSteps++;
      const fTotal =
        foundations[0].length +
        foundations[1].length +
        foundations[2].length +
        foundations[3].length;
      if (fTotal === 52) return true;

      let progressed = false;

      // 1. Safe & immediate foundation plays from tableau
      const safeCap = minFoundationRank() + 2;
      for (let c = 0; c < 7; c++) {
        const col = tableau[c];
        if (col.length === 0) continue;
        const top = col[col.length - 1];
        const fIdx = canFoundation(top);
        if (fIdx !== -1 && (top.rank <= safeCap || (stock.length === 0 && waste.length === 0))) {
          foundations[fIdx].push(col.pop()!);
          flipExposed(c);
          progressed = true;
          break;
        }
      }
      if (progressed) {
        stagnantCycles = 0;
        continue;
      }

      // 2. Foundation play from waste
      if (waste.length > 0) {
        const top = waste[waste.length - 1];
        const fIdx = canFoundation(top);
        if (fIdx !== -1 && top.rank <= safeCap + 1) {
          foundations[fIdx].push(waste.pop()!);
          progressed = true;
          stagnantCycles = 0;
          continue;
        }
      }

      // 3. Tableau stack move that reveals a face-down card or clears a column for a waiting King
      const hasBlockedKing = tableau.some((col) => {
        const firstUp = col.findIndex((c) => c.faceUp);
        return firstUp > 0 && col[firstUp].rank === 13;
      });
      const wasteKing = waste.length > 0 && waste[waste.length - 1].rank === 13;

      for (let c = 0; c < 7 && !progressed; c++) {
        const col = tableau[c];
        const firstUp = col.findIndex((card) => card.faceUp);
        if (firstUp === -1) continue;
        const lead = col[firstUp];
        // Never move a base King to another empty column
        if (firstUp === 0 && lead.rank === 13) continue;

        for (let dest = 0; dest < 7; dest++) {
          if (dest === c) continue;
          if (tableau[dest].length === 0 && firstUp === 0 && !hasBlockedKing && !wasteKing) continue;
          if (canTab(lead, dest)) {
            if (firstUp > 0 || (firstUp === 0 && (hasBlockedKing || wasteKing) && tableau[dest].length > 0)) {
              const moved = col.splice(firstUp);
              tableau[dest].push(...moved);
              flipExposed(c);
              progressed = true;
              break;
            }
          }
        }
      }
      if (progressed) {
        stagnantCycles = 0;
        continue;
      }

      // 4. Waste to tableau
      if (waste.length > 0) {
        const top = waste[waste.length - 1];
        for (let dest = 0; dest < 7; dest++) {
          if (canTab(top, dest)) {
            tableau[dest].push(waste.pop()!);
            progressed = true;
            break;
          }
        }
      }
      if (progressed) {
        stagnantCycles = 0;
        continue;
      }

      // 5. Any remaining legal foundation move (even above safeCap)
      for (let c = 0; c < 7; c++) {
        const col = tableau[c];
        if (col.length === 0) continue;
        const fIdx = canFoundation(col[col.length - 1]);
        if (fIdx !== -1) {
          foundations[fIdx].push(col.pop()!);
          flipExposed(c);
          progressed = true;
          break;
        }
      }
      if (!progressed && waste.length > 0) {
        const fIdx = canFoundation(waste[waste.length - 1]);
        if (fIdx !== -1) {
          foundations[fIdx].push(waste.pop()!);
          progressed = true;
        }
      }
      if (progressed) {
        stagnantCycles = 0;
        continue;
      }

      // 6. Stock draw or recycle
      if (stock.length > 0) {
        const drawn = stock.pop()!;
        drawn.faceUp = true;
        waste.push(drawn);
      } else if (waste.length > 0) {
        while (waste.length > 0) {
          const c = waste.pop()!;
          c.faceUp = false;
          stock.push(c);
        }
        stagnantCycles++;
      } else {
        break;
      }
    }

    const finalCount =
      foundations[0].length +
      foundations[1].length +
      foundations[2].length +
      foundations[3].length;
    return finalCount === 52;
  }

  /**
   * Builds a guaranteed 100% solvable fallback layout if rapid random search
   * hits its time budget on a very constrained CPU.
   */
  private buildGuaranteedFallbackDeal(): { stock: Card[]; tableau: Card[][] } {
    // Layered alternating-color cascades with Aces accessible early: guaranteed solvable
    const bySuit = (suit: Suit, rank: Rank, faceUp = false): Card => ({
      id: `${suit}-${rank}`,
      suit,
      rank,
      color: suitColor(suit),
      faceUp,
    });

    // Build tableau where lower cards sit above higher cards and Aces are accessible immediately
    const tableau: Card[][] = [
      [bySuit('spades', 1, true)],
      [bySuit('hearts', 1, false), bySuit('clubs', 7, true)],
      [bySuit('diamonds', 2, false), bySuit('spades', 2, false), bySuit('hearts', 6, true)],
      [
        bySuit('clubs', 1, false),
        bySuit('hearts', 2, false),
        bySuit('diamonds', 1, false),
        bySuit('spades', 5, true),
      ],
      [
        bySuit('clubs', 2, false),
        bySuit('spades', 3, false),
        bySuit('hearts', 3, false),
        bySuit('diamonds', 3, false),
        bySuit('diamonds', 4, true),
      ],
      [
        bySuit('clubs', 3, false),
        bySuit('spades', 4, false),
        bySuit('hearts', 4, false),
        bySuit('clubs', 4, false),
        bySuit('hearts', 5, false),
        bySuit('clubs', 5, true),
      ],
      [
        bySuit('diamonds', 5, false),
        bySuit('spades', 6, false),
        bySuit('diamonds', 6, false),
        bySuit('clubs', 6, false),
        bySuit('spades', 7, false),
        bySuit('hearts', 7, false),
        bySuit('diamonds', 7, true),
      ],
    ];

    const used = new Set<string>();
    for (const col of tableau) {
      for (const c of col) used.add(c.id);
    }

    const stock: Card[] = [];
    // Push ranks 13 down to 8 so popping stock draws 8, 9, 10, J, Q, K smoothly in order
    for (let r = 13; r >= 1; r--) {
      for (const suit of SUITS) {
        const id = `${suit}-${r}`;
        if (!used.has(id)) {
          stock.push(bySuit(suit, r as Rank, false));
        }
      }
    }

    return { stock, tableau };
  }

  public newDeal(customSeed?: number): void {
    this.dealNumber += 1;
    const baseSeed =
      customSeed !== undefined
        ? customSeed
        : ((Date.now() ^ (this.dealNumber * 2654435761)) >>> 0);

    const startTime = performance.now();
    let chosen: { stock: Card[]; tableau: Card[][] } | null = null;

    // Try up to 40 friendly random candidates within a strict 12ms boot budget
    for (let attempt = 0; attempt < 40; attempt++) {
      const candidate = this.buildFriendlyCandidate((baseSeed + attempt * 7919) >>> 0);
      if (this.isCandidateWinnable(candidate)) {
        chosen = candidate;
        break;
      }
      if (performance.now() - startTime > 12) {
        break;
      }
    }

    if (!chosen) {
      chosen = this.buildGuaranteedFallbackDeal();
    }

    this.stock = chosen.stock;
    this.waste = [];
    this.foundations = [[], [], [], []];
    this.tableau = chosen.tableau;
    this.score = 0;
    this.moves = 0;
    this.won = false;
    this.undoStack = [];
  }

  public canPlaceOnFoundation(card: Card, foundationIdx: number): boolean {
    if (foundationIdx < 0 || foundationIdx > 3) return false;
    const pile = this.foundations[foundationIdx];
    if (pile.length === 0) return card.rank === 1;
    const top = pile[pile.length - 1];
    return top.suit === card.suit && card.rank === top.rank + 1;
  }

  public findFoundationForCard(card: Card): number {
    // First look for an existing matching suit stack
    for (let f = 0; f < 4; f++) {
      const pile = this.foundations[f];
      if (pile.length > 0 && this.canPlaceOnFoundation(card, f)) return f;
    }
    // For Aces, prefer the matching embossed suit slot (Spades=0, Hearts=1, Diamonds=2, Clubs=3)
    if (card.rank === 1) {
      const preferred = SUITS.indexOf(card.suit);
      if (preferred >= 0 && this.canPlaceOnFoundation(card, preferred)) {
        return preferred;
      }
      for (let f = 0; f < 4; f++) {
        if (this.canPlaceOnFoundation(card, f)) return f;
      }
    }
    return -1;
  }

  public canPlaceOnTableau(bottomCard: Card, colIdx: number): boolean {
    if (colIdx < 0 || colIdx > 6) return false;
    const col = this.tableau[colIdx];
    if (col.length === 0) return bottomCard.rank === 13;
    const top = col[col.length - 1];
    return top.faceUp && top.color !== bottomCard.color && bottomCard.rank === top.rank - 1;
  }

  public getCardsForRef(ref: PileRef): Card[] {
    if (ref.type === 'waste') {
      return this.waste.length > 0 ? [this.waste[this.waste.length - 1]] : [];
    }
    if (ref.type === 'foundation') {
      const f = this.foundations[ref.index];
      return f && f.length > 0 ? [f[f.length - 1]] : [];
    }
    if (ref.type === 'tableau') {
      const col = this.tableau[ref.index];
      if (!col || col.length === 0) return [];
      const idx = ref.cardIndex ?? col.length - 1;
      if (idx < 0 || idx >= col.length || !col[idx].faceUp) return [];
      return col.slice(idx);
    }
    return [];
  }

  public isLegalMove(from: PileRef, to: PileRef): boolean {
    if (from.type === 'stock') return false;
    if (from.type === to.type && from.index === to.index) return false;

    const moving = this.getCardsForRef(from);
    if (moving.length === 0) return false;

    if (to.type === 'foundation') {
      if (moving.length !== 1) return false;
      return this.canPlaceOnFoundation(moving[0], to.index);
    }

    if (to.type === 'tableau') {
      return this.canPlaceOnTableau(moving[0], to.index);
    }

    return false;
  }

  public drawOrRecycleStock(): MoveResult {
    const emptyResult: MoveResult = {
      moved: false,
      cardsMoved: [],
      from: { type: 'stock', index: 0 },
      to: { type: 'waste', index: 0 },
      scoreDelta: 0,
      flippedCard: null,
      flippedColumn: null,
      recycled: false,
      won: false,
    };

    if (this.won) return emptyResult;

    if (this.stock.length > 0) {
      this.undoStack.push(this.takeSnapshot());
      const drawn = this.stock.pop()!;
      drawn.faceUp = true;
      this.waste.push(drawn);
      this.moves += 1;
      return {
        moved: true,
        cardsMoved: [drawn],
        from: { type: 'stock', index: 0 },
        to: { type: 'waste', index: 0 },
        scoreDelta: 0,
        flippedCard: null,
        flippedColumn: null,
        recycled: false,
        won: false,
      };
    }

    if (this.waste.length > 0) {
      this.undoStack.push(this.takeSnapshot());
      const recycledCards: Card[] = [];
      while (this.waste.length > 0) {
        const c = this.waste.pop()!;
        c.faceUp = false;
        this.stock.push(c);
        recycledCards.push(c);
      }
      this.moves += 1;
      return {
        moved: true,
        cardsMoved: recycledCards,
        from: { type: 'waste', index: 0 },
        to: { type: 'stock', index: 0 },
        scoreDelta: 0,
        flippedCard: null,
        flippedColumn: null,
        recycled: true,
        won: false,
      };
    }

    return emptyResult;
  }

  public executeMove(from: PileRef, to: PileRef): MoveResult {
    const fail: MoveResult = {
      moved: false,
      cardsMoved: [],
      from,
      to,
      scoreDelta: 0,
      flippedCard: null,
      flippedColumn: null,
      recycled: false,
      won: false,
    };

    if (this.won || !this.isLegalMove(from, to)) return fail;

    this.undoStack.push(this.takeSnapshot());

    let moving: Card[] = [];
    if (from.type === 'waste') {
      moving = [this.waste.pop()!];
    } else if (from.type === 'foundation') {
      moving = [this.foundations[from.index].pop()!];
    } else if (from.type === 'tableau') {
      const col = this.tableau[from.index];
      const startIdx = from.cardIndex ?? col.length - 1;
      moving = col.splice(startIdx);
    }

    if (to.type === 'foundation') {
      this.foundations[to.index].push(moving[0]);
    } else if (to.type === 'tableau') {
      this.tableau[to.index].push(...moving);
    }

    // Score calculation per exact Velvet Solitaire spec
    let rawDelta = 0;
    if (from.type === 'tableau' && to.type === 'foundation') rawDelta += 10;
    else if (from.type === 'waste' && to.type === 'foundation') rawDelta += 10;
    else if (from.type === 'waste' && to.type === 'tableau') rawDelta += 5;
    else if (from.type === 'foundation' && to.type === 'tableau') rawDelta -= 10;

    // Flip exposed face-down tableau card (+5 pts)
    let flippedCard: Card | null = null;
    let flippedColumn: number | null = null;
    if (from.type === 'tableau') {
      const srcCol = this.tableau[from.index];
      if (srcCol.length > 0 && !srcCol[srcCol.length - 1].faceUp) {
        srcCol[srcCol.length - 1].faceUp = true;
        flippedCard = srcCol[srcCol.length - 1];
        flippedColumn = from.index;
        rawDelta += 5;
      }
    }

    // Victory check (+100 bonus)
    let justWon = false;
    if (this.foundationCount === 52 && !this.won) {
      this.won = true;
      justWon = true;
      rawDelta += 100;
    }

    const prevScore = this.score;
    this.score = Math.max(0, this.score + rawDelta);
    const actualDelta = this.score - prevScore;
    this.moves += 1;

    return {
      moved: true,
      cardsMoved: moving,
      from,
      to,
      scoreDelta: actualDelta,
      flippedCard,
      flippedColumn,
      recycled: false,
      won: justWon,
    };
  }

  /**
   * Smart One-Tap / Click destination resolver:
   * Foundation FIRST, then best valid Tableau column!
   */
  public findSmartMove(from: PileRef): MovePlan | null {
    if (this.won) return null;

    if (from.type === 'stock') {
      if (this.stock.length === 0 && this.waste.length === 0) return null;
      return {
        type: 'stock',
        from: { type: 'stock', index: 0 },
        to: { type: 'waste', index: 0 },
        cardCount: 1,
      };
    }

    const moving = this.getCardsForRef(from);
    if (moving.length === 0) return null;
    const lead = moving[0];

    // 1. Foundation first (for single top card from Waste or Tableau)
    if (moving.length === 1 && (from.type === 'waste' || from.type === 'tableau')) {
      const fIdx = this.findFoundationForCard(lead);
      if (fIdx !== -1) {
        return {
          type: 'move',
          from,
          to: { type: 'foundation', index: fIdx },
          cardCount: 1,
          cardId: lead.id,
        };
      }
    }

    // 2. Best valid Tableau column
    let bestCol = -1;
    let bestPriority = -1;

    for (let colIdx = 0; colIdx < 7; colIdx++) {
      if (from.type === 'tableau' && from.index === colIdx) continue;
      if (!this.canPlaceOnTableau(lead, colIdx)) continue;

      const destCol = this.tableau[colIdx];
      // Prevent pointless King bounce from base of one empty column to another empty column
      if (
        from.type === 'tableau' &&
        (from.cardIndex ?? this.tableau[from.index].length - 1) === 0 &&
        destCol.length === 0
      ) {
        continue;
      }

      // Prefer non-empty columns over empty ones, and longer runs cleanly
      const priority = destCol.length > 0 ? 100 + destCol.length : 50;
      if (priority > bestPriority) {
        bestPriority = priority;
        bestCol = colIdx;
      }
    }

    if (bestCol !== -1) {
      return {
        type: 'move',
        from,
        to: { type: 'tableau', index: bestCol },
        cardCount: moving.length,
        cardId: lead.id,
      };
    }

    return null;
  }

  /**
   * Computes the smartest, non-looping hint move on the current board.
   */
  public computeBestHint(): MovePlan | null {
    if (this.won) return null;

    // 1. Tableau top card -> Foundation (lowest rank first: Ace, 2, 3...)
    let bestTabFoundation: { plan: MovePlan; rank: number } | null = null;
    for (let c = 0; c < 7; c++) {
      const col = this.tableau[c];
      if (col.length === 0) continue;
      const top = col[col.length - 1];
      const fIdx = this.findFoundationForCard(top);
      if (fIdx !== -1) {
        if (!bestTabFoundation || top.rank < bestTabFoundation.rank) {
          bestTabFoundation = {
            rank: top.rank,
            plan: {
              type: 'move',
              from: { type: 'tableau', index: c, cardIndex: col.length - 1 },
              to: { type: 'foundation', index: fIdx },
              cardCount: 1,
              cardId: top.id,
            },
          };
        }
      }
    }
    if (bestTabFoundation) return bestTabFoundation.plan;

    // 2. Waste top card -> Foundation
    if (this.waste.length > 0) {
      const top = this.waste[this.waste.length - 1];
      const fIdx = this.findFoundationForCard(top);
      if (fIdx !== -1) {
        return {
          type: 'move',
          from: { type: 'waste', index: 0 },
          to: { type: 'foundation', index: fIdx },
          cardCount: 1,
          cardId: top.id,
        };
      }
    }

    // 3. Tableau stack -> Tableau column that reveals a face-down card
    for (let c = 0; c < 7; c++) {
      const col = this.tableau[c];
      const firstUp = col.findIndex((card) => card.faceUp);
      if (firstUp <= 0) continue; // Only moves that uncover a face-down card here
      const lead = col[firstUp];
      for (let dest = 0; dest < 7; dest++) {
        if (dest === c) continue;
        if (this.canPlaceOnTableau(lead, dest)) {
          return {
            type: 'move',
            from: { type: 'tableau', index: c, cardIndex: firstUp },
            to: { type: 'tableau', index: dest },
            cardCount: col.length - firstUp,
            cardId: lead.id,
          };
        }
      }
    }

    // 4. Waste top card -> Tableau column
    if (this.waste.length > 0) {
      const top = this.waste[this.waste.length - 1];
      for (let dest = 0; dest < 7; dest++) {
        if (this.canPlaceOnTableau(top, dest)) {
          return {
            type: 'move',
            from: { type: 'waste', index: 0 },
            to: { type: 'tableau', index: dest },
            cardCount: 1,
            cardId: top.id,
          };
        }
      }
    }

    // 5. Moving an entire base face-up stack (non-King) to open an empty column for a waiting King
    const hasWaitingKing =
      (this.waste.length > 0 && this.waste[this.waste.length - 1].rank === 13) ||
      this.tableau.some((col) => {
        const firstUp = col.findIndex((c) => c.faceUp);
        return firstUp > 0 && col[firstUp].rank === 13;
      });
    if (hasWaitingKing) {
      for (let c = 0; c < 7; c++) {
        const col = this.tableau[c];
        if (col.length === 0 || !col[0].faceUp || col[0].rank === 13) continue;
        for (let dest = 0; dest < 7; dest++) {
          if (dest === c || this.tableau[dest].length === 0) continue;
          if (this.canPlaceOnTableau(col[0], dest)) {
            return {
              type: 'move',
              from: { type: 'tableau', index: c, cardIndex: 0 },
              to: { type: 'tableau', index: dest },
              cardCount: col.length,
              cardId: col[0].id,
            };
          }
        }
      }
    }

    // 6. Partial tableau stack split ONLY if it immediately unlocks a Foundation card beneath it
    for (let c = 0; c < 7; c++) {
      const col = this.tableau[c];
      for (let idx = 1; idx < col.length; idx++) {
        if (!col[idx].faceUp || !col[idx - 1].faceUp) continue;
        const uncovered = col[idx - 1];
        if (this.findFoundationForCard(uncovered) === -1) continue;
        const lead = col[idx];
        for (let dest = 0; dest < 7; dest++) {
          if (dest === c) continue;
          if (this.canPlaceOnTableau(lead, dest)) {
            return {
              type: 'move',
              from: { type: 'tableau', index: c, cardIndex: idx },
              to: { type: 'tableau', index: dest },
              cardCount: col.length - idx,
              cardId: lead.id,
            };
          }
        }
      }
    }

    // 7. Tap Stock to draw or recycle Waste
    if (this.stock.length > 0 || this.waste.length > 0) {
      return {
        type: 'stock',
        from: { type: 'stock', index: 0 },
        to: { type: 'waste', index: 0 },
        cardCount: 1,
      };
    }

    return null;
  }

  public getNextAutoCompleteMove(): MovePlan | null {
    if (!this.canAutoComplete) return null;

    let best: { plan: MovePlan; rank: number } | null = null;
    for (let c = 0; c < 7; c++) {
      const col = this.tableau[c];
      if (col.length === 0) continue;
      const top = col[col.length - 1];
      const fIdx = this.findFoundationForCard(top);
      if (fIdx !== -1) {
        if (!best || top.rank < best.rank) {
          best = {
            rank: top.rank,
            plan: {
              type: 'move',
              from: { type: 'tableau', index: c, cardIndex: col.length - 1 },
              to: { type: 'foundation', index: fIdx },
              cardCount: 1,
              cardId: top.id,
            },
          };
        }
      }
    }
    return best ? best.plan : null;
  }

  public undo(): boolean {
    if (!this.canUndo) return false;
    const prev = this.undoStack.pop()!;
    this.stock = prev.stock;
    this.waste = prev.waste;
    this.foundations = prev.foundations;
    this.tableau = prev.tableau;
    this.score = prev.score;
    this.moves = prev.moves;
    this.won = prev.won;
    return true;
  }
}
