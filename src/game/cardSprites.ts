import { Rank, SUITS, Suit, rankLabel, suitColor } from './types';

const RED_INK = '#c41e2a';
const BLACK_INK = '#151922';
const GOLD_MAIN = '#c99b3b';
const GOLD_BRIGHT = '#ebd07e';
const GOLD_DARK = '#8c661c';

// Standard symmetrical pip layout coordinates in normalized inner box [-1..1, -1..1]
// Each entry: [nx, ny, inverted]
const PIP_LAYOUTS: Record<number, Array<[number, number, boolean]>> = {
  2: [
    [0, -0.78, false],
    [0, 0.78, true],
  ],
  3: [
    [0, -0.78, false],
    [0, 0, false],
    [0, 0.78, true],
  ],
  4: [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  5: [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [0, 0, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  6: [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [-0.56, 0, false],
    [0.56, 0, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  7: [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [0, -0.39, false],
    [-0.56, 0, false],
    [0.56, 0, false],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  8: [
    [-0.56, -0.78, false],
    [0.56, -0.78, false],
    [0, -0.39, false],
    [-0.56, 0, false],
    [0.56, 0, false],
    [0, 0.39, true],
    [-0.56, 0.78, true],
    [0.56, 0.78, true],
  ],
  9: [
    [-0.56, -0.82, false],
    [0.56, -0.82, false],
    [-0.56, -0.28, false],
    [0.56, -0.28, false],
    [0, 0, false],
    [-0.56, 0.28, true],
    [0.56, 0.28, true],
    [-0.56, 0.82, true],
    [0.56, 0.82, true],
  ],
  10: [
    [-0.56, -0.82, false],
    [0.56, -0.82, false],
    [0, -0.54, false],
    [-0.56, -0.28, false],
    [0.56, -0.28, false],
    [-0.56, 0.28, true],
    [0.56, 0.28, true],
    [0, 0.54, true],
    [-0.56, 0.82, true],
    [0.56, 0.82, true],
  ],
};

export function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Draws a razor-sharp custom Bézier vector playing-card suit icon centered at (cx, cy).
 * `size` represents the approximate visual height of the icon.
 */
export function drawSuitIcon(
  ctx: CanvasRenderingContext2D,
  suit: Suit,
  cx: number,
  cy: number,
  size: number,
  color?: string,
  inverted = false,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  if (inverted) ctx.rotate(Math.PI);
  const s = size * 0.5;
  ctx.fillStyle = color ?? (suitColor(suit) === 'red' ? RED_INK : BLACK_INK);

  ctx.beginPath();
  if (suit === 'hearts') {
    ctx.moveTo(0, s * 0.92);
    ctx.bezierCurveTo(-s * 0.18, s * 0.52, -s * 0.98, s * 0.16, -s * 0.96, -s * 0.34);
    ctx.bezierCurveTo(-s * 0.96, -s * 0.86, -s * 0.36, -s * 1.0, 0, -s * 0.44);
    ctx.bezierCurveTo(s * 0.36, -s * 1.0, s * 0.96, -s * 0.86, s * 0.96, -s * 0.34);
    ctx.bezierCurveTo(s * 0.98, s * 0.16, s * 0.18, s * 0.52, 0, s * 0.92);
    ctx.closePath();
    ctx.fill();
  } else if (suit === 'diamonds') {
    // Subtle curved luxury royal diamond
    ctx.moveTo(0, -s * 0.98);
    ctx.quadraticCurveTo(s * 0.32, -s * 0.34, s * 0.82, 0);
    ctx.quadraticCurveTo(s * 0.32, s * 0.34, 0, s * 0.98);
    ctx.quadraticCurveTo(-s * 0.32, s * 0.34, -s * 0.82, 0);
    ctx.quadraticCurveTo(-s * 0.32, -s * 0.34, 0, -s * 0.98);
    ctx.closePath();
    ctx.fill();
  } else if (suit === 'spades') {
    // Upper leaf
    ctx.moveTo(0, -s * 0.96);
    ctx.bezierCurveTo(s * 0.22, -s * 0.52, s * 0.96, -s * 0.12, s * 0.92, s * 0.3);
    ctx.bezierCurveTo(s * 0.88, s * 0.7, s * 0.38, s * 0.78, s * 0.12, s * 0.42);
    // Pedestal stem
    ctx.quadraticCurveTo(s * 0.14, s * 0.74, s * 0.38, s * 0.94);
    ctx.lineTo(-s * 0.38, s * 0.94);
    ctx.quadraticCurveTo(-s * 0.14, s * 0.74, -s * 0.12, s * 0.42);
    ctx.bezierCurveTo(-s * 0.38, s * 0.78, -s * 0.88, s * 0.7, -s * 0.92, s * 0.3);
    ctx.bezierCurveTo(-s * 0.96, -s * 0.12, -s * 0.22, -s * 0.52, 0, -s * 0.96);
    ctx.closePath();
    ctx.fill();
  } else {
    // Clubs: three balanced clover lobes + sharp pedestal stem
    const r = s * 0.44;
    ctx.arc(0, -s * 0.44, r, 0, Math.PI * 2);
    ctx.moveTo(-s * 0.48 + r, s * 0.16);
    ctx.arc(-s * 0.48, s * 0.16, r, 0, Math.PI * 2);
    ctx.moveTo(s * 0.48 + r, s * 0.16);
    ctx.arc(s * 0.48, s * 0.16, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-s * 0.22, s * 0.12);
    ctx.lineTo(s * 0.22, s * 0.12);
    ctx.quadraticCurveTo(s * 0.14, s * 0.68, s * 0.4, s * 0.94);
    ctx.lineTo(-s * 0.4, s * 0.94);
    ctx.quadraticCurveTo(-s * 0.14, s * 0.68, -s * 0.22, s * 0.12);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export class CardSpriteAtlas {
  private faceSprites = new Map<string, HTMLCanvasElement>();
  private backSprite: HTMLCanvasElement | null = null;
  private cachedW = 0;
  private cachedH = 0;
  private cachedDpr = 0;

  public ensureSize(cardW: number, cardH: number, radius: number, dpr: number): void {
    const rw = Math.round(cardW);
    const rh = Math.round(cardH);
    const rdpr = Math.round(dpr * 100) / 100;
    if (this.cachedW === rw && this.cachedH === rh && this.cachedDpr === rdpr && this.backSprite) {
      return;
    }

    this.cachedW = rw;
    this.cachedH = rh;
    this.cachedDpr = rdpr;
    this.faceSprites.clear();

    this.backSprite = this.renderCardBack(rw, rh, radius, rdpr);
    for (const suit of SUITS) {
      for (let r = 1; r <= 13; r++) {
        const rank = r as Rank;
        const id = `${suit}-${rank}`;
        this.faceSprites.set(id, this.renderCardFace(suit, rank, rw, rh, radius, rdpr));
      }
    }
  }

  public getFace(cardId: string): HTMLCanvasElement | undefined {
    return this.faceSprites.get(cardId);
  }

  public getBack(): HTMLCanvasElement | null {
    return this.backSprite;
  }

  private createCanvas(w: number, h: number, dpr: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.ceil(w * dpr));
    canvas.height = Math.max(1, Math.ceil(h * dpr));
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    return [canvas, ctx];
  }

  /**
   * Renders the ornate emerald-and-gold diamond lattice playing card back.
   */
  private renderCardBack(w: number, h: number, radius: number, dpr: number): HTMLCanvasElement {
    const [canvas, ctx] = this.createCanvas(w, h, dpr);
    const pad = Math.max(2, Math.round(w * 0.055));

    // Crisp ivory outer rim
    roundedRectPath(ctx, 0.5, 0.5, w - 1, h - 1, radius);
    const rimGrad = ctx.createLinearGradient(0, 0, 0, h);
    rimGrad.addColorStop(0, '#fffcf3');
    rimGrad.addColorStop(1, '#ede4cd');
    ctx.fillStyle = rimGrad;
    ctx.fill();
    ctx.strokeStyle = 'rgba(20, 16, 10, 0.36)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Inner emerald velvet panel
    const ix = pad;
    const iy = pad;
    const iw = w - pad * 2;
    const ih = h - pad * 2;
    const ir = Math.max(2, radius - pad * 0.65);

    ctx.save();
    roundedRectPath(ctx, ix, iy, iw, ih, ir);
    ctx.clip();

    const emeraldGrad = ctx.createRadialGradient(
      w * 0.5,
      h * 0.42,
      w * 0.05,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.72,
    );
    emeraldGrad.addColorStop(0, '#147251');
    emeraldGrad.addColorStop(0.55, '#0b4d36');
    emeraldGrad.addColorStop(1, '#04271b');
    ctx.fillStyle = emeraldGrad;
    ctx.fillRect(ix, iy, iw, ih);

    // Ornate champagne-gold diamond lattice
    const step = Math.max(7, Math.round(w * 0.145));
    ctx.strokeStyle = 'rgba(229, 193, 108, 0.42)';
    ctx.lineWidth = Math.max(0.65, w * 0.008);
    ctx.beginPath();
    for (let x = -ih; x < iw + ih; x += step) {
      ctx.moveTo(ix + x, iy);
      ctx.lineTo(ix + x + ih, iy + ih);
      ctx.moveTo(ix + x, iy + ih);
      ctx.lineTo(ix + x + ih, iy);
    }
    ctx.stroke();

    // Subtle secondary finer cross-filigree
    ctx.fillStyle = 'rgba(235, 208, 126, 0.38)';
    const dotR = Math.max(0.7, w * 0.011);
    for (let y = iy + step * 0.5; y < iy + ih; y += step) {
      for (let x = ix + step * 0.5; x < ix + iw; x += step) {
        ctx.beginPath();
        ctx.arc(x, y, dotR, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center diamond medallion
    const cx = w * 0.5;
    const cy = h * 0.5;
    const mw = iw * 0.33;
    const mh = ih * 0.24;

    ctx.beginPath();
    ctx.moveTo(cx, cy - mh);
    ctx.lineTo(cx + mw, cy);
    ctx.lineTo(cx, cy + mh);
    ctx.lineTo(cx - mw, cy);
    ctx.closePath();
    ctx.fillStyle = '#073525';
    ctx.fill();
    ctx.strokeStyle = GOLD_BRIGHT;
    ctx.lineWidth = Math.max(1, w * 0.014);
    ctx.stroke();

    // Inner four-point gold star emblem
    const sw = mw * 0.56;
    const sh = mh * 0.56;
    ctx.beginPath();
    ctx.moveTo(cx, cy - sh);
    ctx.quadraticCurveTo(cx + sw * 0.18, cy - sh * 0.18, cx + sw, cy);
    ctx.quadraticCurveTo(cx + sw * 0.18, cy + sh * 0.18, cx, cy + sh);
    ctx.quadraticCurveTo(cx - sw * 0.18, cy + sh * 0.18, cx - sw, cy);
    ctx.quadraticCurveTo(cx - sw * 0.18, cy - sh * 0.18, cx, cy - sh);
    ctx.closePath();
    ctx.fillStyle = GOLD_BRIGHT;
    ctx.fill();

    ctx.restore();

    // Double brushed-gold inner border lines
    roundedRectPath(ctx, ix + 0.5, iy + 0.5, iw - 1, ih - 1, ir);
    ctx.strokeStyle = GOLD_MAIN;
    ctx.lineWidth = Math.max(1, w * 0.015);
    ctx.stroke();

    if (w >= 64) {
      roundedRectPath(ctx, ix + 3, iy + 3, iw - 6, ih - 6, Math.max(1, ir - 2));
      ctx.strokeStyle = 'rgba(235, 208, 126, 0.55)';
      ctx.lineWidth = 0.75;
      ctx.stroke();
    }

    return canvas;
  }

  /**
   * Renders a crisp ivory playing card face with bold top corner indices & luxury artwork.
   */
  private renderCardFace(
    suit: Suit,
    rank: Rank,
    w: number,
    h: number,
    radius: number,
    dpr: number,
  ): HTMLCanvasElement {
    const [canvas, ctx] = this.createCanvas(w, h, dpr);
    const isCompact = w < 68;
    const color = suitColor(suit) === 'red' ? RED_INK : BLACK_INK;
    const label = rankLabel(rank);

    // Ivory parchment card body
    roundedRectPath(ctx, 0.5, 0.5, w - 1, h - 1, radius);
    const faceGrad = ctx.createLinearGradient(0, 0, 0, h);
    faceGrad.addColorStop(0, '#fffef9');
    faceGrad.addColorStop(0.65, '#fcf8ee');
    faceGrad.addColorStop(1, '#f3ebd8');
    ctx.fillStyle = faceGrad;
    ctx.fill();

    // Subtle crisp border + inner specular edge
    ctx.strokeStyle = 'rgba(30, 24, 15, 0.28)';
    ctx.lineWidth = 1;
    ctx.stroke();

    roundedRectPath(ctx, 1.5, 1.5, w - 3, h - 3, Math.max(1, radius - 1));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // --- TOP HEADER STRIP (always 100% legible in stacked tableau cascades!) ---
    if (isCompact) {
      // Mobile Portrait (~50x72): Bold Rank top-left + Crisp Suit top-right in the top 22px strip
      const fontSize = Math.max(13, Math.round(w * 0.32));
      ctx.fillStyle = color;
      ctx.font = `800 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';

      const rankX = Math.max(3.5, w * 0.085);
      const rankY = Math.max(3, h * 0.048);
      if (label === '10') {
        ctx.save();
        ctx.translate(rankX, rankY);
        ctx.scale(0.8, 1);
        ctx.fillText(label, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(label, rankX, rankY);
      }

      // Crisp suit icon aligned right in the top header band
      const topSuitSize = Math.max(10.5, w * 0.245);
      drawSuitIcon(ctx, suit, w * 0.77, rankY + fontSize * 0.52, topSuitSize, color);

      // Subtle hairline divider below top strip on court cards, plus crisp center emblem
      if (rank >= 11) {
        this.drawCompactCourtCenter(ctx, suit, rank, w, h, color);
      } else if (rank === 1) {
        this.drawAceCenter(ctx, suit, w, h, color, true);
      } else {
        drawSuitIcon(ctx, suit, w * 0.5, h * 0.62, w * 0.46, color);
      }
    } else {
      // Desktop / Tablet (>= 68px wide): Bold top-left Rank + Suit index, top-right mini suit,
      // inverted bottom-right corner index, and rich classic interior pip/court artwork
      const fontSize = Math.round(w * 0.215);
      ctx.fillStyle = color;
      ctx.font = `800 ${fontSize}px Georgia, "Times New Roman", serif`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'center';

      const cornerX = w * 0.145;
      const rankY = h * 0.045;
      if (label === '10') {
        ctx.save();
        ctx.translate(cornerX, rankY);
        ctx.scale(0.82, 1);
        ctx.fillText(label, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(label, cornerX, rankY);
      }

      // Corner mini-suit right under top-left rank + subtle top-right strip suit for stacked clarity
      const cornerSuitSize = w * 0.135;
      drawSuitIcon(ctx, suit, cornerX, rankY + fontSize + cornerSuitSize * 0.52, cornerSuitSize, color);
      drawSuitIcon(ctx, suit, w * 0.855, rankY + fontSize * 0.52, w * 0.145, color);

      // Bottom-right inverted corner index
      ctx.save();
      ctx.translate(w, h);
      ctx.rotate(Math.PI);
      ctx.fillStyle = color;
      ctx.font = `800 ${fontSize}px Georgia, "Times New Roman", serif`;
      ctx.textBaseline = 'top';
      ctx.textAlign = 'center';
      if (label === '10') {
        ctx.save();
        ctx.translate(cornerX, rankY);
        ctx.scale(0.82, 1);
        ctx.fillText(label, 0, 0);
        ctx.restore();
      } else {
        ctx.fillText(label, cornerX, rankY);
      }
      drawSuitIcon(ctx, suit, cornerX, rankY + fontSize + cornerSuitSize * 0.52, cornerSuitSize, color);
      ctx.restore();

      // Center interior artwork
      if (rank === 1) {
        this.drawAceCenter(ctx, suit, w, h, color, false);
      } else if (rank >= 11) {
        this.drawDesktopCourtCenter(ctx, suit, rank, w, h, color);
      } else {
        this.drawDesktopPips(ctx, suit, rank, w, h, color);
      }
    }

    return canvas;
  }

  private drawAceCenter(
    ctx: CanvasRenderingContext2D,
    suit: Suit,
    w: number,
    h: number,
    color: string,
    compact: boolean,
  ): void {
    const cx = w * 0.5;
    const cy = compact ? h * 0.62 : h * 0.5;
    const size = compact ? w * 0.52 : w * 0.44;

    // Subtle luxury gold filigree diamond halo behind Aces
    ctx.save();
    const rx = size * 0.66;
    const ry = size * 0.72;
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry);
    ctx.lineTo(cx + rx, cy);
    ctx.lineTo(cx, cy + ry);
    ctx.lineTo(cx - rx, cy);
    ctx.closePath();
    ctx.strokeStyle = suit === 'spades' ? GOLD_MAIN : 'rgba(201, 155, 59, 0.38)';
    ctx.lineWidth = compact ? 1 : 1.3;
    ctx.stroke();

    if (suit === 'spades' && !compact) {
      ctx.beginPath();
      ctx.arc(cx, cy, size * 0.68, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(201, 155, 59, 0.32)';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    ctx.restore();

    drawSuitIcon(ctx, suit, cx, cy, size, color);

    // Ornate inner gold highlight dot on Ace of Spades
    if (suit === 'spades') {
      ctx.save();
      ctx.fillStyle = GOLD_BRIGHT;
      ctx.beginPath();
      ctx.arc(cx, cy - size * 0.04, Math.max(1.5, size * 0.075), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawCompactCourtCenter(
    ctx: CanvasRenderingContext2D,
    suit: Suit,
    rank: Rank,
    w: number,
    h: number,
    color: string,
  ): void {
    const bx = w * 0.14;
    const by = h * 0.36;
    const bw = w * 0.72;
    const bh = h * 0.54;

    // Royal inner champagne frame
    roundedRectPath(ctx, bx, by, bw, bh, 3);
    ctx.fillStyle = suitColor(suit) === 'red' ? 'rgba(196, 30, 42, 0.05)' : 'rgba(21, 25, 34, 0.05)';
    ctx.fill();
    ctx.strokeStyle = GOLD_MAIN;
    ctx.lineWidth = 1;
    ctx.stroke();

    // Small gold crown/emblem above centered suit
    this.drawRoyalCrown(ctx, w * 0.5, by + bh * 0.28, bw * 0.44, rank, color);
    drawSuitIcon(ctx, suit, w * 0.5, by + bh * 0.68, bw * 0.48, color);
  }

  private drawDesktopCourtCenter(
    ctx: CanvasRenderingContext2D,
    suit: Suit,
    rank: Rank,
    w: number,
    h: number,
    color: string,
  ): void {
    const bx = w * 0.24;
    const by = h * 0.16;
    const bw = w * 0.52;
    const bh = h * 0.68;

    ctx.save();
    roundedRectPath(ctx, bx, by, bw, bh, 4);
    const bgGrad = ctx.createLinearGradient(bx, by, bx + bw, by + bh);
    if (suitColor(suit) === 'red') {
      bgGrad.addColorStop(0, 'rgba(201, 155, 59, 0.12)');
      bgGrad.addColorStop(0.5, 'rgba(196, 30, 42, 0.07)');
      bgGrad.addColorStop(1, 'rgba(201, 155, 59, 0.14)');
    } else {
      bgGrad.addColorStop(0, 'rgba(201, 155, 59, 0.12)');
      bgGrad.addColorStop(0.5, 'rgba(11, 77, 54, 0.08)');
      bgGrad.addColorStop(1, 'rgba(201, 155, 59, 0.14)');
    }
    ctx.fillStyle = bgGrad;
    ctx.fill();

    ctx.strokeStyle = GOLD_MAIN;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Inner filigree line
    roundedRectPath(ctx, bx + 2.5, by + 2.5, bw - 5, bh - 5, 2.5);
    ctx.strokeStyle = 'rgba(201, 155, 59, 0.45)';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    // Decorative diagonal sash
    ctx.save();
    roundedRectPath(ctx, bx + 2, by + 2, bw - 4, bh - 4, 2.5);
    ctx.clip();
    ctx.strokeStyle = 'rgba(201, 155, 59, 0.18)';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(bx - 10, by + bh * 0.75);
    ctx.lineTo(bx + bw + 10, by + bh * 0.25);
    ctx.stroke();
    ctx.restore();

    // Top & bottom mirrored royal crests
    this.drawRoyalCrown(ctx, w * 0.5, by + bh * 0.25, bw * 0.54, rank, color);
    ctx.save();
    ctx.translate(w * 0.5, by + bh * 0.75);
    ctx.rotate(Math.PI);
    this.drawRoyalCrown(ctx, 0, 0, bw * 0.54, rank, color);
    ctx.restore();

    // Central framed suit medallion
    const cx = w * 0.5;
    const cy = h * 0.5;
    ctx.beginPath();
    ctx.arc(cx, cy, bw * 0.27, 0, Math.PI * 2);
    ctx.fillStyle = '#fffdf7';
    ctx.fill();
    ctx.strokeStyle = GOLD_MAIN;
    ctx.lineWidth = 1.1;
    ctx.stroke();
    drawSuitIcon(ctx, suit, cx, cy, bw * 0.34, color);

    // Subtle corner pips inside court frame
    drawSuitIcon(ctx, suit, bx + bw * 0.18, by + bh * 0.11, bw * 0.17, color);
    drawSuitIcon(ctx, suit, bx + bw * 0.82, by + bh * 0.89, bw * 0.17, color, true);

    ctx.restore();
  }

  private drawRoyalCrown(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    width: number,
    rank: Rank,
    accentColor: string,
  ): void {
    const hw = width * 0.5;
    const hh = width * 0.36;
    ctx.save();
    ctx.translate(cx, cy);

    if (rank === 13) {
      // King: 3-spired imperial gold crown
      ctx.beginPath();
      ctx.moveTo(-hw, hh);
      ctx.lineTo(-hw * 1.05, -hh * 0.7);
      ctx.lineTo(-hw * 0.42, hh * 0.05);
      ctx.lineTo(0, -hh * 1.1);
      ctx.lineTo(hw * 0.42, hh * 0.05);
      ctx.lineTo(hw * 1.05, -hh * 0.7);
      ctx.lineTo(hw, hh);
      ctx.closePath();
      ctx.fillStyle = GOLD_MAIN;
      ctx.fill();
      ctx.strokeStyle = GOLD_DARK;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Jewel accents
      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.arc(0, hh * 0.42, Math.max(1.2, width * 0.075), 0, Math.PI * 2);
      ctx.fill();
    } else if (rank === 12) {
      // Queen: graceful coronet with pearls
      ctx.beginPath();
      ctx.moveTo(-hw * 0.9, hh);
      ctx.quadraticCurveTo(-hw * 0.8, -hh * 0.4, -hw * 0.35, -hh * 0.15);
      ctx.quadraticCurveTo(0, -hh * 1.25, hw * 0.35, -hh * 0.15);
      ctx.quadraticCurveTo(hw * 0.8, -hh * 0.4, hw * 0.9, hh);
      ctx.closePath();
      ctx.fillStyle = GOLD_BRIGHT;
      ctx.fill();
      ctx.strokeStyle = GOLD_DARK;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = accentColor;
      for (const px of [-hw * 0.75, 0, hw * 0.75]) {
        const py = px === 0 ? -hh * 0.92 : -hh * 0.35;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(1.1, width * 0.065), 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      // Jack: heraldic diamond shield crest
      ctx.beginPath();
      ctx.moveTo(0, -hh * 1.0);
      ctx.lineTo(hw * 0.72, -hh * 0.35);
      ctx.lineTo(hw * 0.5, hh * 0.72);
      ctx.lineTo(0, hh * 1.05);
      ctx.lineTo(-hw * 0.5, hh * 0.72);
      ctx.lineTo(-hw * 0.72, -hh * 0.35);
      ctx.closePath();
      ctx.fillStyle = GOLD_MAIN;
      ctx.fill();
      ctx.strokeStyle = GOLD_DARK;
      ctx.lineWidth = 0.8;
      ctx.stroke();

      ctx.fillStyle = accentColor;
      ctx.beginPath();
      ctx.moveTo(0, -hh * 0.48);
      ctx.lineTo(hw * 0.28, 0);
      ctx.lineTo(0, hh * 0.48);
      ctx.lineTo(-hw * 0.28, 0);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private drawDesktopPips(
    ctx: CanvasRenderingContext2D,
    suit: Suit,
    rank: Rank,
    w: number,
    h: number,
    color: string,
  ): void {
    const layout = PIP_LAYOUTS[rank];
    if (!layout) return;

    const cx = w * 0.5;
    const cy = h * 0.5;
    const spanX = w * 0.22;
    const spanY = h * 0.335;
    const pipSize = rank >= 9 ? w * 0.165 : w * 0.185;

    for (const [nx, ny, inv] of layout) {
      drawSuitIcon(ctx, suit, cx + nx * spanX, cy + ny * spanY, pipSize, color, inv);
    }
  }
}
