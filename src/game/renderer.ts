import { CardSpriteAtlas, drawSuitIcon, roundedRectPath } from './cardSprites';
import { getPileCardRect, getTableauCardRects, getTableauEmptyRect } from './layout';
import { SolitaireEngine } from './solitaireEngine';
import { Card, LayoutMetrics, MovePlan, PileRef, Point, Rect, SUITS } from './types';

export interface DragVisualState {
  from: PileRef;
  cards: Card[];
  x: number;
  y: number;
  vx: number;
  tilt: number;
  hoverTarget: PileRef | null;
}

interface FlightAnim {
  cards: Card[];
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  stepY: number;
  elapsed: number;
  duration: number;
  arcHeight: number;
  flipMidway: boolean;
  startFaceUp: boolean;
  endFaceUp: boolean;
  hideCardIds: Set<string>;
  onComplete?: () => void;
}

interface FlipAnim {
  cardId: string;
  elapsed: number;
  duration: number;
}

interface PopAnim {
  cardId: string;
  elapsed: number;
  duration: number;
  strength: number;
}

interface WiggleAnim {
  cardId: string;
  elapsed: number;
  duration: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  diamond: boolean;
  rot: number;
  vrot: number;
}

interface ScorePopup {
  x: number;
  y: number;
  text: string;
  elapsed: number;
  duration: number;
  big: boolean;
}

interface DustMote {
  nx: number;
  ny: number;
  r: number;
  vx: number;
  vy: number;
  phase: number;
  alpha: number;
}

interface BounceCard {
  card: Card;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
}

interface HintVisual {
  plan: MovePlan;
  elapsed: number;
  duration: number;
}

function easeOutCubic(t: number): number {
  const inv = 1 - Math.max(0, Math.min(1, t));
  return 1 - inv * inv * inv;
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = Math.max(0, Math.min(1, t)) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
}

export class VelvetRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private atlas = new CardSpriteAtlas();

  private tableCache: HTMLCanvasElement | null = null;
  private tableCacheW = 0;
  private tableCacheH = 0;
  private tableCacheDpr = 0;
  private feltPattern: CanvasPattern | null = null;

  private dpr = 1;
  private ambientTime = 0;

  private flights: FlightAnim[] = [];
  private flips: FlipAnim[] = [];
  private pops: PopAnim[] = [];
  private wiggles: WiggleAnim[] = [];
  private particles: Particle[] = [];
  private popups: ScorePopup[] = [];
  private dustMotes: DustMote[] = [];
  private hintVisual: HintVisual | null = null;

  // Classic Solitaire victory bouncing cascade
  private victoryActive = false;
  private bounceCards: BounceCard[] = [];
  private victoryQueue: Array<{ card: Card; foundationIdx: number }> = [];
  private victorySpawnTimer = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Failed to initialize 2D canvas context');
    this.ctx = ctx;

    for (let i = 0; i < 24; i++) {
      this.dustMotes.push({
        nx: Math.random(),
        ny: Math.random(),
        r: 0.9 + Math.random() * 1.9,
        vx: (Math.random() - 0.5) * 0.008,
        vy: -0.004 - Math.random() * 0.008,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.08 + Math.random() * 0.16,
      });
    }
  }

  public syncCanvasSize(width: number, height: number): void {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.max(1, Math.round(width * this.dpr));
    const targetH = Math.max(1, Math.round(height * this.dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
      this.canvas.style.width = `${width}px`;
      this.canvas.style.height = `${height}px`;
    }
  }

  public clearTransientEffects(): void {
    this.flights = [];
    this.flips = [];
    this.pops = [];
    this.wiggles = [];
    this.particles = [];
    this.popups = [];
    this.hintVisual = null;
    this.victoryActive = false;
    this.bounceCards = [];
    this.victoryQueue = [];
  }

  public spawnFlight(opts: {
    cards: Card[];
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    stepY: number;
    duration?: number;
    arcHeight?: number;
    flipMidway?: boolean;
    startFaceUp?: boolean;
    endFaceUp?: boolean;
    onComplete?: () => void;
  }): void {
    const hideCardIds = new Set(opts.cards.map((c) => c.id));
    this.flights.push({
      cards: opts.cards.map((c) => ({ ...c })),
      fromX: opts.fromX,
      fromY: opts.fromY,
      toX: opts.toX,
      toY: opts.toY,
      stepY: opts.stepY,
      elapsed: 0,
      duration: opts.duration ?? 0.2,
      arcHeight: opts.arcHeight ?? 20,
      flipMidway: opts.flipMidway ?? false,
      startFaceUp: opts.startFaceUp ?? true,
      endFaceUp: opts.endFaceUp ?? true,
      hideCardIds,
      onComplete: opts.onComplete,
    });
  }

  public spawnFlip(cardId: string): void {
    this.flips.push({ cardId, elapsed: 0, duration: 0.19 });
  }

  public spawnPop(cardId: string, strength = 0.07): void {
    this.pops.push({ cardId, elapsed: 0, duration: 0.24, strength });
  }

  public spawnWiggle(cardId: string): void {
    this.wiggles = this.wiggles.filter((w) => w.cardId !== cardId);
    this.wiggles.push({ cardId, elapsed: 0, duration: 0.24 });
  }

  public spawnGoldBurst(x: number, y: number, count = 14, intense = false): void {
    const palette = intense
      ? ['#fff5cc', '#f3d27a', '#d8a63c', '#ffffff', '#6ee7b7']
      : ['#fff4c4', '#ebd07e', '#c99b3b', '#ffffff'];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = (intense ? 95 : 55) + Math.random() * (intense ? 145 : 85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (intense ? 45 : 22),
        size: (intense ? 3.2 : 2.2) + Math.random() * 2.8,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.35,
        color: palette[i % palette.length],
        diamond: i % 2 === 0,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 8,
      });
    }
  }

  public spawnScorePopup(x: number, y: number, delta: number, big = false): void {
    if (delta === 0) return;
    const sign = delta > 0 ? '+' : '';
    this.popups.push({
      x,
      y,
      text: `${sign}${delta}`,
      elapsed: 0,
      duration: big ? 1.25 : 0.85,
      big,
    });
  }

  public showHint(plan: MovePlan | null): void {
    if (!plan) {
      this.hintVisual = null;
      return;
    }
    this.hintVisual = {
      plan,
      elapsed: 0,
      duration: 3.4,
    };
  }

  public clearHint(): void {
    this.hintVisual = null;
  }

  public startVictoryCascade(engine: SolitaireEngine, layout: LayoutMetrics): void {
    this.victoryActive = true;
    this.bounceCards = [];
    this.victoryQueue = [];
    this.victorySpawnTimer = 0;

    // Interleave K -> A from the 4 foundations for iconic Solitaire fountain
    for (let idx = 12; idx >= 0; idx--) {
      for (let f = 0; f < 4; f++) {
        const card = engine.foundations[f][idx];
        if (card) {
          this.victoryQueue.push({ card: { ...card, faceUp: true }, foundationIdx: f });
        }
      }
    }

    for (let f = 0; f < 4; f++) {
      const r = layout.foundationRects[f];
      this.spawnGoldBurst(r.x + r.w * 0.5, r.y + r.h * 0.5, 22, true);
    }
  }

  public update(dt: number, layout: LayoutMetrics): void {
    const safeDt = Math.min(0.05, Math.max(0, dt));
    this.ambientTime += safeDt;

    // Update dust motes
    for (const m of this.dustMotes) {
      m.nx += m.vx * safeDt;
      m.ny += m.vy * safeDt;
      if (m.ny < -0.04) {
        m.ny = 1.04;
        m.nx = Math.random();
      }
      if (m.nx < -0.04) m.nx = 1.04;
      if (m.nx > 1.04) m.nx = -0.04;
    }

    // Update flights
    for (let i = this.flights.length - 1; i >= 0; i--) {
      const f = this.flights[i];
      f.elapsed += safeDt;
      if (f.elapsed >= f.duration) {
        const cb = f.onComplete;
        this.flights.splice(i, 1);
        cb?.();
      }
    }

    // Update flips
    for (let i = this.flips.length - 1; i >= 0; i--) {
      this.flips[i].elapsed += safeDt;
      if (this.flips[i].elapsed >= this.flips[i].duration) {
        this.flips.splice(i, 1);
      }
    }

    // Update scale pops
    for (let i = this.pops.length - 1; i >= 0; i--) {
      this.pops[i].elapsed += safeDt;
      if (this.pops[i].elapsed >= this.pops[i].duration) {
        this.pops.splice(i, 1);
      }
    }

    // Update wiggles
    for (let i = this.wiggles.length - 1; i >= 0; i--) {
      this.wiggles[i].elapsed += safeDt;
      if (this.wiggles[i].elapsed >= this.wiggles[i].duration) {
        this.wiggles.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 260 * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.vx *= 0.98;
      p.rot += p.vrot * safeDt;
    }

    // Update score popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      this.popups[i].elapsed += safeDt;
      if (this.popups[i].elapsed >= this.popups[i].duration) {
        this.popups.splice(i, 1);
      }
    }

    // Update hint pulse
    if (this.hintVisual) {
      this.hintVisual.elapsed += safeDt;
      if (this.hintVisual.elapsed >= this.hintVisual.duration) {
        this.hintVisual = null;
      }
    }

    // Update victory bouncing cards cascade
    if (this.victoryActive) {
      this.victorySpawnTimer -= safeDt;
      if (this.victoryQueue.length > 0 && this.victorySpawnTimer <= 0) {
        const next = this.victoryQueue.shift()!;
        const fRect = layout.foundationRects[next.foundationIdx];
        const dir = (next.foundationIdx % 2 === 0 ? -1 : 1) * (120 + Math.random() * 190);
        this.bounceCards.push({
          card: next.card,
          x: fRect.x,
          y: fRect.y,
          vx: dir,
          vy: -(90 + Math.random() * 150),
          rot: 0,
          vrot: (Math.random() - 0.5) * 3.4,
        });
        this.victorySpawnTimer = 0.085;
      }

      const gravity = 820;
      const floorY = layout.height - layout.cardH - 4;
      for (let i = this.bounceCards.length - 1; i >= 0; i--) {
        const b = this.bounceCards[i];
        b.vy += gravity * safeDt;
        b.x += b.vx * safeDt;
        b.y += b.vy * safeDt;
        b.rot += b.vrot * safeDt;
        if (b.y > floorY) {
          b.y = floorY;
          b.vy = -Math.abs(b.vy) * 0.78;
          b.vrot *= 0.88;
          if (Math.random() < 0.45) {
            this.spawnGoldBurst(b.x + layout.cardW * 0.5, floorY + layout.cardH, 4, false);
          }
        }
        if (b.x < -layout.cardW * 1.5 || b.x > layout.width + layout.cardW * 1.5) {
          this.bounceCards.splice(i, 1);
        }
      }
    }
  }

  private ensureFeltPattern(): CanvasPattern | null {
    if (this.feltPattern) return this.feltPattern;
    const tile = document.createElement('canvas');
    tile.width = 64;
    tile.height = 64;
    const tctx = tile.getContext('2d')!;
    // Fine linen/baize micro-grain
    for (let y = 0; y < 64; y += 2) {
      for (let x = 0; x < 64; x += 2) {
        const v = (Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
        const n = Math.abs(v);
        if (n > 0.62) {
          tctx.fillStyle = 'rgba(255, 248, 220, 0.026)';
          tctx.fillRect(x, y, 2, 1);
        } else if (n < 0.34) {
          tctx.fillStyle = 'rgba(0, 10, 6, 0.045)';
          tctx.fillRect(x, y, 1, 2);
        }
      }
    }
    this.feltPattern = this.ctx.createPattern(tile, 'repeat');
    return this.feltPattern;
  }

  private ensureTableCache(layout: LayoutMetrics): HTMLCanvasElement {
    if (
      this.tableCache &&
      this.tableCacheW === layout.width &&
      this.tableCacheH === layout.height &&
      this.tableCacheDpr === this.dpr
    ) {
      return this.tableCache;
    }

    this.tableCacheW = layout.width;
    this.tableCacheH = layout.height;
    this.tableCacheDpr = this.dpr;

    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(layout.width * this.dpr));
    c.height = Math.max(1, Math.ceil(layout.height * this.dpr));
    const ctx = c.getContext('2d')!;
    ctx.scale(this.dpr, this.dpr);

    const w = layout.width;
    const h = layout.height;

    // 1. Luxury radial emerald velvet baize spotlight
    const bgGrad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.3,
      Math.min(w, h) * 0.04,
      w * 0.5,
      h * 0.48,
      Math.max(w, h) * 0.78,
    );
    bgGrad.addColorStop(0, '#116849');
    bgGrad.addColorStop(0.42, '#0a4c34');
    bgGrad.addColorStop(0.8, '#053121');
    bgGrad.addColorStop(1, '#021b12');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    // 2. Subtle baize cloth texture
    const pattern = this.ensureFeltPattern();
    if (pattern) {
      ctx.fillStyle = pattern;
      ctx.fillRect(0, 0, w, h);
    }

    // 3. Soft corner vignette
    const vig = ctx.createRadialGradient(
      w * 0.5,
      h * 0.5,
      Math.min(w, h) * 0.35,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.76,
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(1, 'rgba(0, 8, 5, 0.42)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, w, h);

    // 4. Brushed champagne-gold parlor frame lines with mitered corner accents
    const inset = layout.mode === 'portrait' ? 5 : 14;
    const frameR = layout.mode === 'portrait' ? 8 : 16;
    roundedRectPath(ctx, inset, inset, w - inset * 2, h - inset * 2, frameR);
    ctx.strokeStyle = 'rgba(218, 180, 96, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (layout.mode === 'landscape') {
      roundedRectPath(ctx, inset + 4, inset + 4, w - (inset + 4) * 2, h - (inset + 4) * 2, frameR - 3);
      ctx.strokeStyle = 'rgba(218, 180, 96, 0.11)';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    }

    // 5. Embossed low-contrast royal velvet watermark in lower center
    const wmX = w * 0.5;
    const wmY = Math.min(h * 0.72, layout.tableauY + layout.cardH * 1.9);
    const wmR = Math.min(w, h) * 0.11;
    ctx.save();
    ctx.globalAlpha = 0.055;
    ctx.strokeStyle = '#ebd07e';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(wmX, wmY - wmR);
    ctx.lineTo(wmX + wmR * 0.82, wmY);
    ctx.lineTo(wmX, wmY + wmR);
    ctx.lineTo(wmX - wmR * 0.82, wmY);
    ctx.closePath();
    ctx.stroke();
    drawSuitIcon(ctx, 'spades', wmX, wmY, wmR * 0.88, '#ebd07e');
    ctx.restore();

    // 6. Recessed Pile Wells
    this.drawEmptySlot(ctx, layout.stockRect, layout.radius, 'stock');
    this.drawEmptySlot(ctx, layout.wasteRect, layout.radius, 'waste');
    for (let f = 0; f < 4; f++) {
      this.drawEmptySlot(ctx, layout.foundationRects[f], layout.radius, 'foundation', f);
    }
    for (let col = 0; col < 7; col++) {
      this.drawEmptySlot(ctx, getTableauEmptyRect(layout, col), layout.radius, 'tableau');
    }

    this.tableCache = c;
    return c;
  }

  private drawEmptySlot(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    radius: number,
    kind: 'stock' | 'waste' | 'foundation' | 'tableau',
    index = 0,
  ): void {
    ctx.save();
    roundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    ctx.fillStyle = kind === 'foundation' ? 'rgba(2, 22, 14, 0.34)' : 'rgba(2, 22, 14, 0.22)';
    ctx.fill();

    ctx.strokeStyle =
      kind === 'foundation' ? 'rgba(226, 190, 108, 0.42)' : 'rgba(226, 190, 108, 0.22)';
    ctx.lineWidth = kind === 'foundation' ? 1.35 : 1;
    ctx.stroke();

    const cx = rect.x + rect.w * 0.5;
    const cy = rect.y + rect.h * 0.5;

    if (kind === 'stock') {
      // Elegant gold circular recycle emblem
      const r = Math.min(rect.w, rect.h) * 0.22;
      ctx.strokeStyle = 'rgba(235, 208, 126, 0.42)';
      ctx.lineWidth = Math.max(1.5, rect.w * 0.032);
      ctx.beginPath();
      ctx.arc(cx, cy, r, -Math.PI * 0.72, Math.PI * 0.85);
      ctx.stroke();
      // Arrowhead
      const ax = cx + Math.cos(-Math.PI * 0.72) * r;
      const ay = cy + Math.sin(-Math.PI * 0.72) * r;
      ctx.fillStyle = 'rgba(235, 208, 126, 0.48)';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - r * 0.45, ay + r * 0.15);
      ctx.lineTo(ax - r * 0.08, ay - r * 0.42);
      ctx.closePath();
      ctx.fill();
    } else if (kind === 'foundation') {
      // Embossed brushed-gold filigree 'A' & corner micro-suit watermark
      ctx.fillStyle = 'rgba(235, 208, 126, 0.25)';
      ctx.font = `700 ${Math.round(rect.w * 0.38)}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('A', cx, cy + 1);
      // Subtle diamond ring around A
      const rr = rect.w * 0.32;
      ctx.strokeStyle = 'rgba(235, 208, 126, 0.18)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      ctx.moveTo(cx, cy - rr);
      ctx.lineTo(cx + rr * 0.86, cy);
      ctx.lineTo(cx, cy + rr);
      ctx.lineTo(cx - rr * 0.86, cy);
      ctx.closePath();
      ctx.stroke();

      // Tiny decorative suit watermark at bottom edge of slot
      drawSuitIcon(ctx, SUITS[index % 4], cx, rect.y + rect.h * 0.82, rect.w * 0.16, 'rgba(235, 208, 126, 0.22)');
    } else if (kind === 'tableau') {
      // Subtle 'K' guide emblem for Kings on empty columns
      ctx.fillStyle = 'rgba(235, 208, 126, 0.13)';
      ctx.font = `700 ${Math.round(rect.w * 0.34)}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('K', cx, cy + 1);
    }

    ctx.restore();
  }

  private drawCardSprite(
    ctx: CanvasRenderingContext2D,
    card: Card,
    x: number,
    y: number,
    w: number,
    h: number,
    opts?: {
      faceUpOverride?: boolean;
      scaleX?: number;
      scaleY?: number;
      rotation?: number;
      shadowBlur?: number;
      shadowOffsetY?: number;
      shadowAlpha?: number;
    },
  ): void {
    const faceUp = opts?.faceUpOverride ?? card.faceUp;
    const sprite = faceUp ? this.atlas.getFace(card.id) : this.atlas.getBack();
    if (!sprite) return;

    const sx = opts?.scaleX ?? 1;
    const sy = opts?.scaleY ?? 1;
    const rot = opts?.rotation ?? 0;
    const shadowBlur = opts?.shadowBlur ?? 7;
    const shadowOffsetY = opts?.shadowOffsetY ?? 3;
    const shadowAlpha = opts?.shadowAlpha ?? 0.34;

    ctx.save();
    ctx.translate(x + w * 0.5, y + h * 0.5);
    if (rot !== 0) ctx.rotate(rot);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);

    ctx.shadowColor = `rgba(0, 12, 8, ${shadowAlpha})`;
    ctx.shadowBlur = shadowBlur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = shadowOffsetY;

    ctx.drawImage(sprite, -w * 0.5, -h * 0.5, w, h);
    ctx.restore();
  }

  private drawGlowHighlight(
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    radius: number,
    alpha: number,
    lineWidth = 2.6,
  ): void {
    ctx.save();
    roundedRectPath(ctx, rect.x - 1.5, rect.y - 1.5, rect.w + 3, rect.h + 3, radius + 1.5);
    ctx.shadowColor = `rgba(246, 211, 101, ${alpha})`;
    ctx.shadowBlur = 16;
    ctx.strokeStyle = `rgba(255, 232, 152, ${alpha})`;
    ctx.lineWidth = lineWidth;
    ctx.stroke();
    ctx.fillStyle = `rgba(246, 211, 101, ${alpha * 0.14})`;
    ctx.fill();
    ctx.restore();
  }

  public render(
    engine: SolitaireEngine,
    layout: LayoutMetrics,
    drag: DragVisualState | null,
  ): void {
    this.syncCanvasSize(layout.width, layout.height);
    this.atlas.ensureSize(layout.cardW, layout.cardH, layout.radius, this.dpr);

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Cached emerald velvet tabletop + pile wells
    const backdrop = this.ensureTableCache(layout);
    ctx.drawImage(backdrop, 0, 0, layout.width, layout.height);

    // 2. Ambient velvet golden dust motes
    ctx.save();
    for (const m of this.dustMotes) {
      const shimmer = 0.55 + 0.45 * Math.sin(this.ambientTime * 1.4 + m.phase);
      ctx.fillStyle = `rgba(245, 219, 146, ${m.alpha * shimmer})`;
      ctx.beginPath();
      ctx.arc(m.nx * layout.width, m.ny * layout.height, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Collect hidden card IDs (currently dragged or flying)
    const hiddenIds = new Set<string>();
    if (drag) {
      for (const c of drag.cards) hiddenIds.add(c.id);
    }
    for (const f of this.flights) {
      for (const id of f.hideCardIds) hiddenIds.add(id);
    }

    // 3. Highlight legal drop targets subtly during drag
    if (drag) {
      const pulse = 0.45 + 0.2 * Math.sin(this.ambientTime * 6);
      if (drag.cards.length === 1) {
        for (let f = 0; f < 4; f++) {
          const t: PileRef = { type: 'foundation', index: f };
          if (engine.isLegalMove(drag.from, t)) {
            const isHover = drag.hoverTarget?.type === 'foundation' && drag.hoverTarget.index === f;
            this.drawGlowHighlight(
              ctx,
              layout.foundationRects[f],
              layout.radius,
              isHover ? 0.95 : pulse * 0.65,
              isHover ? 3.2 : 2,
            );
          }
        }
      }
      for (let c = 0; c < 7; c++) {
        if (drag.from.type === 'tableau' && drag.from.index === c) continue;
        const t: PileRef = { type: 'tableau', index: c };
        if (engine.isLegalMove(drag.from, t)) {
          const isHover = drag.hoverTarget?.type === 'tableau' && drag.hoverTarget.index === c;
          const col = engine.tableau[c];
          const highlightRect =
            col.length === 0
              ? getTableauEmptyRect(layout, c)
              : getTableauCardRects(layout, col, c)[col.length - 1];
          this.drawGlowHighlight(
            ctx,
            highlightRect,
            layout.radius,
            isHover ? 0.95 : pulse * 0.55,
            isHover ? 3.2 : 1.8,
          );
        }
      }
    }

    // 4. Stock Pile (with tactile stacked deck depth)
    if (engine.stock.length > 0) {
      const layers = Math.min(3, Math.ceil(engine.stock.length / 8));
      for (let l = layers - 1; l >= 0; l--) {
        const offset = l * 1.6;
        const card = engine.stock[engine.stock.length - 1];
        this.drawCardSprite(
          ctx,
          card,
          layout.stockRect.x - offset,
          layout.stockRect.y - offset,
          layout.cardW,
          layout.cardH,
          {
            faceUpOverride: false,
            shadowBlur: l === layers - 1 ? 8 : 2,
            shadowOffsetY: l === layers - 1 ? 4 : 1,
            shadowAlpha: l === layers - 1 ? 0.4 : 0.16,
          },
        );
      }
      // Subtle stock card count badge tucked cleanly in lower-right corner of deck
      const bx = layout.stockRect.x + layout.cardW - 3;
      const by = layout.stockRect.y + layout.cardH - 3;
      ctx.save();
      ctx.fillStyle = 'rgba(4, 30, 20, 0.88)';
      ctx.strokeStyle = 'rgba(235, 208, 126, 0.72)';
      ctx.lineWidth = 1;
      const badgeR = layout.mode === 'portrait' ? 8.5 : 10.5;
      const cx = bx - badgeR * 0.92;
      const cy = by - badgeR * 0.92;
      ctx.beginPath();
      ctx.arc(cx, cy, badgeR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#f8e6b0';
      ctx.font = `700 ${layout.mode === 'portrait' ? 9 : 11}px -apple-system, BlinkMacSystemFont, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(engine.stock.length), cx, cy + 0.5);
      ctx.restore();
    }

    // 5. Waste Pile (show subtle 2-card depth peek underneath top card)
    const visibleWaste = engine.waste.filter((c) => !hiddenIds.has(c.id));
    if (visibleWaste.length > 0) {
      const startIdx = Math.max(0, visibleWaste.length - 3);
      for (let i = startIdx; i < visibleWaste.length; i++) {
        const card = visibleWaste[i];
        const depthIdx = i - startIdx;
        const countShown = visibleWaste.length - startIdx;
        const shift = (depthIdx - (countShown - 1)) * (layout.mode === 'portrait' ? 2.5 : 4);
        const wiggleX = this.getWiggleOffset(card.id);
        this.drawCardSprite(
          ctx,
          card,
          layout.wasteRect.x + shift + wiggleX,
          layout.wasteRect.y,
          layout.cardW,
          layout.cardH,
          {
            faceUpOverride: true,
            shadowBlur: i === visibleWaste.length - 1 ? 8 : 3,
            shadowOffsetY: 3,
            shadowAlpha: i === visibleWaste.length - 1 ? 0.34 : 0.16,
          },
        );
      }
    }

    // 6. Four Foundation Piles
    for (let f = 0; f < 4; f++) {
      const pile = engine.foundations[f];
      const fRect = layout.foundationRects[f];
      // Find topmost non-hidden card (and card beneath it if top is flying/dragged)
      let topVisible: Card | null = null;
      let underVisible: Card | null = null;
      for (let i = pile.length - 1; i >= 0; i--) {
        if (!hiddenIds.has(pile[i].id)) {
          if (!topVisible) topVisible = pile[i];
          else {
            underVisible = pile[i];
            break;
          }
        }
      }
      if (underVisible) {
        this.drawCardSprite(ctx, underVisible, fRect.x, fRect.y, layout.cardW, layout.cardH, {
          faceUpOverride: true,
          shadowBlur: 4,
          shadowOffsetY: 2,
          shadowAlpha: 0.22,
        });
      }
      if (topVisible) {
        const popScale = this.getPopScale(topVisible.id);
        this.drawCardSprite(ctx, topVisible, fRect.x, fRect.y, layout.cardW, layout.cardH, {
          faceUpOverride: true,
          scaleX: popScale,
          scaleY: popScale,
          shadowBlur: 9,
          shadowOffsetY: 3,
          shadowAlpha: 0.36,
        });
      }
    }

    // 7. Seven Tableau Columns
    for (let c = 0; c < 7; c++) {
      const col = engine.tableau[c];
      if (col.length === 0) continue;
      const rects = getTableauCardRects(layout, col, c);

      for (let i = 0; i < col.length; i++) {
        const card = col[i];
        if (hiddenIds.has(card.id)) continue;

        const r = rects[i];
        const wiggleX = this.getWiggleOffset(card.id);
        const popScale = this.getPopScale(card.id);
        const flip = this.flips.find((fl) => fl.cardId === card.id);

        let scaleX = popScale;
        let scaleY = popScale;
        let faceUpOverride = card.faceUp;
        let liftY = 0;

        if (flip) {
          const p = Math.min(1, flip.elapsed / flip.duration);
          if (p < 0.5) {
            scaleX = Math.max(0.04, 1 - p * 2);
            faceUpOverride = false;
          } else {
            scaleX = Math.max(0.04, (p - 0.5) * 2);
            faceUpOverride = true;
          }
          liftY = -Math.sin(p * Math.PI) * 7;
        }

        this.drawCardSprite(ctx, card, r.x + wiggleX, r.y + liftY, r.w, r.h, {
          faceUpOverride,
          scaleX,
          scaleY,
          shadowBlur: card.faceUp ? 7 : 4,
          shadowOffsetY: card.faceUp ? 3 : 2,
          shadowAlpha: card.faceUp ? 0.32 : 0.24,
        });
      }
    }

    // 8. Active Hint Pulsing Gold Rings & Guide Arc
    if (this.hintVisual && !drag) {
      this.renderHintOverlay(ctx, engine, layout, this.hintVisual);
    }

    // 9. Flying Cards
    for (const flight of this.flights) {
      const rawT = Math.min(1, flight.elapsed / flight.duration);
      const t = easeOutCubic(rawT);
      const cx = flight.fromX + (flight.toX - flight.fromX) * t;
      const arc = Math.sin(rawT * Math.PI) * flight.arcHeight;
      const cy = flight.fromY + (flight.toY - flight.fromY) * t - arc;
      const elevScale = 1 + Math.sin(rawT * Math.PI) * 0.045;

      let flipScaleX = elevScale;
      let faceUp = flight.endFaceUp;
      if (flight.flipMidway) {
        if (rawT < 0.5) {
          flipScaleX = Math.max(0.05, (1 - rawT * 2) * elevScale);
          faceUp = flight.startFaceUp;
        } else {
          flipScaleX = Math.max(0.05, (rawT - 0.5) * 2 * elevScale);
          faceUp = flight.endFaceUp;
        }
      }

      for (let i = 0; i < flight.cards.length; i++) {
        this.drawCardSprite(
          ctx,
          flight.cards[i],
          cx,
          cy + i * flight.stepY,
          layout.cardW,
          layout.cardH,
          {
            faceUpOverride: faceUp,
            scaleX: flipScaleX,
            scaleY: elevScale,
            shadowBlur: 16 + arc * 0.35,
            shadowOffsetY: 8 + arc * 0.4,
            shadowAlpha: 0.4,
          },
        );
      }
    }

    // 10. Actively Dragged Card Stack (on top of everything on table)
    if (drag) {
      const step = layout.defaultFaceUpStep;
      for (let i = 0; i < drag.cards.length; i++) {
        this.drawCardSprite(
          ctx,
          drag.cards[i],
          drag.x,
          drag.y + i * step,
          layout.cardW,
          layout.cardH,
          {
            faceUpOverride: true,
            scaleX: 1.04,
            scaleY: 1.04,
            rotation: drag.tilt,
            shadowBlur: 22,
            shadowOffsetY: 13,
            shadowAlpha: 0.46,
          },
        );
      }
    }

    // 11. Victory Bouncing Card Cascade
    if (this.victoryActive && this.bounceCards.length > 0) {
      for (const b of this.bounceCards) {
        this.drawCardSprite(ctx, b.card, b.x, b.y, layout.cardW, layout.cardH, {
          faceUpOverride: true,
          rotation: b.rot,
          shadowBlur: 12,
          shadowOffsetY: 6,
          shadowAlpha: 0.38,
        });
      }
    }

    // 12. Golden Sparkle Particles
    for (const p of this.particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.diamond) {
        const s = p.size;
        ctx.beginPath();
        ctx.moveTo(0, -s);
        ctx.lineTo(s * 0.65, 0);
        ctx.lineTo(0, s);
        ctx.lineTo(-s * 0.65, 0);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 13. Floating Gold Score Popups
    for (const pop of this.popups) {
      const t = Math.min(1, pop.elapsed / pop.duration);
      const lift = easeOutCubic(t) * (pop.big ? 46 : 30);
      const alpha = t < 0.7 ? 1 : Math.max(0, 1 - (t - 0.7) / 0.3);
      const scale = t < 0.2 ? 0.7 + easeOutBack(t / 0.2) * 0.3 : 1;

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(pop.x, pop.y - lift);
      ctx.scale(scale, scale);
      ctx.font = `800 ${pop.big ? 24 : 16}px Georgia, "Times New Roman", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(3, 24, 16, 0.85)';
      ctx.strokeText(pop.text, 0, 0);
      ctx.fillStyle = '#fae08c';
      ctx.fillText(pop.text, 0, 0);
      ctx.restore();
    }

    ctx.restore();
  }

  private renderHintOverlay(
    ctx: CanvasRenderingContext2D,
    engine: SolitaireEngine,
    layout: LayoutMetrics,
    hint: HintVisual,
  ): void {
    const fade =
      hint.elapsed > hint.duration - 0.5
        ? Math.max(0, (hint.duration - hint.elapsed) / 0.5)
        : 1;
    const pulse = (0.62 + 0.38 * Math.sin(hint.elapsed * 7.5)) * fade;

    const fromRect = getPileCardRect(layout, engine, hint.plan.from);
    this.drawGlowHighlight(ctx, fromRect, layout.radius, pulse, 3.2);

    if (hint.plan.type === 'move') {
      const toRect = getPileCardRect(layout, engine, hint.plan.to);
      this.drawGlowHighlight(ctx, toRect, layout.radius, pulse * 0.9, 2.8);

      // Curved golden guide arc between source & destination
      const sx = fromRect.x + fromRect.w * 0.5;
      const sy = fromRect.y + fromRect.h * 0.35;
      const ex = toRect.x + toRect.w * 0.5;
      const ey = toRect.y + toRect.h * 0.5;
      const mx = (sx + ex) * 0.5;
      const my = Math.min(sy, ey) - Math.min(60, Math.hypot(ex - sx, ey - sy) * 0.25);

      ctx.save();
      ctx.strokeStyle = `rgba(255, 226, 134, ${pulse * 0.78})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 5]);
      ctx.lineDashOffset = -hint.elapsed * 32;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      // Traveling golden pearl along the guide arc
      const u = (hint.elapsed * 0.95) % 1;
      const inv = 1 - u;
      const px = inv * inv * sx + 2 * inv * u * mx + u * u * ex;
      const py = inv * inv * sy + 2 * inv * u * my + u * u * ey;
      ctx.setLineDash([]);
      ctx.fillStyle = `rgba(255, 246, 200, ${fade})`;
      ctx.shadowColor = 'rgba(246, 211, 101, 0.9)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private getPopScale(cardId: string): number {
    const pop = this.pops.find((p) => p.cardId === cardId);
    if (!pop) return 1;
    const t = Math.min(1, pop.elapsed / pop.duration);
    return 1 + Math.sin(t * Math.PI) * pop.strength;
  }

  private getWiggleOffset(cardId: string): number {
    const w = this.wiggles.find((item) => item.cardId === cardId);
    if (!w) return 0;
    const t = Math.min(1, w.elapsed / w.duration);
    return Math.sin(t * Math.PI * 4) * (1 - t) * 6;
  }

  public getCanvasClientOrigin(): Point {
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left, y: rect.top };
  }
}
