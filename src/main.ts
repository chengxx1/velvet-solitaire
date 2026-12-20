import './styles.css';
import { soundEngine } from './audio/soundEngine';
import {
  computeLayout,
  findBestDropTarget,
  getClickableCenter,
  getDestinationLandingRect,
  getPileCardRect,
  hitTestBoard,
} from './game/layout';
import { DragVisualState, VelvetRenderer } from './game/renderer';
import { SolitaireEngine } from './game/solitaireEngine';
import {
  Card,
  GameDebugSnapshot,
  GamePhase,
  HintClientCoords,
  LayoutMetrics,
  MovePlan,
  MoveResult,
  PileRef,
} from './game/types';
import { parseSavePayload, ytSdk } from './sdk/ytgame';

interface ActivePointer {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  downTime: number;
  hit: PileRef;
  cards: Card[];
  offsetX: number;
  offsetY: number;
  dragging: boolean;
}

class VelvetSolitaireApp {
  private engine = new SolitaireEngine();
  private renderer: VelvetRenderer;
  private layout: LayoutMetrics;

  // DOM refs
  private appEl: HTMLElement;
  private stageEl: HTMLElement;
  private canvas: HTMLCanvasElement;
  private toastEl: HTMLElement;

  private scoreEl: HTMLElement;
  private bestEl: HTMLElement;
  private movesEl: HTMLElement;
  private timerEl: HTMLElement;
  private audioStatusEl: HTMLElement;
  private bgmBtn: HTMLButtonElement;
  private pauseBtn: HTMLButtonElement;

  private undoBtn: HTMLButtonElement;
  private hintBtn: HTMLButtonElement;
  private newDealBtn: HTMLButtonElement;
  private autoCompleteBtn: HTMLButtonElement;

  private titleOverlay: HTMLElement;
  private titleBestValue: HTMLElement;
  private playBtn: HTMLButtonElement;

  private pauseOverlay: HTMLElement;
  private pauseSubtext: HTMLElement;
  private pauseActionsEl: HTMLElement;
  private resumeBtn: HTMLButtonElement;
  private pauseRestartBtn: HTMLButtonElement;

  private victoryOverlay: HTMLElement;
  private victoryScoreEl: HTMLElement;
  private victoryBestEl: HTMLElement;
  private victoryMovesEl: HTMLElement;
  private victoryTimeEl: HTMLElement;
  private replayBtn: HTMLButtonElement;

  // App state
  private phase: GamePhase = 'title';
  private phaseBeforeHostPause: GamePhase = 'title';
  private pausedByHost = false;
  private isReady = false;

  private bestScore = 0;
  private wins = 0;
  private gamesPlayed = 0;
  private elapsedSeconds = 0;
  private lastTimerDisplay = '';
  private lastSentBestScore = 0;

  // Pointer & Drag state
  private pointer: ActivePointer | null = null;
  private dragVisual: DragVisualState | null = null;

  // Auto-complete runner
  private autoCompleting = false;
  private autoCompleteCooldown = 0;

  // Toast timer
  private toastTimer: number | null = null;

  // RAF loop
  private rafId = 0;
  private lastFrameTs = 0;

  constructor() {
    this.appEl = document.getElementById('app')!;
    this.stageEl = document.getElementById('canvas-stage')!;
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.toastEl = document.getElementById('table-toast')!;

    this.scoreEl = document.getElementById('hud-score')!;
    this.bestEl = document.getElementById('hud-best')!;
    this.movesEl = document.getElementById('hud-moves')!;
    this.timerEl = document.getElementById('hud-timer')!;
    this.audioStatusEl = document.getElementById('audio-status')!;
    this.bgmBtn = document.getElementById('bgm-btn') as HTMLButtonElement;
    this.pauseBtn = document.getElementById('pause-btn') as HTMLButtonElement;

    this.undoBtn = document.getElementById('undo-btn') as HTMLButtonElement;
    this.hintBtn = document.getElementById('hint-btn') as HTMLButtonElement;
    this.newDealBtn = document.getElementById('new-deal-btn') as HTMLButtonElement;
    this.autoCompleteBtn = document.getElementById('auto-complete-btn') as HTMLButtonElement;

    this.titleOverlay = document.getElementById('overlay-title')!;
    this.titleBestValue = document.getElementById('title-best-value')!;
    this.playBtn = document.getElementById('btn-play') as HTMLButtonElement;

    this.pauseOverlay = document.getElementById('overlay-pause')!;
    this.pauseSubtext = document.getElementById('pause-subtext')!;
    this.pauseActionsEl = document.getElementById('pause-actions')!;
    this.resumeBtn = document.getElementById('btn-resume') as HTMLButtonElement;
    this.pauseRestartBtn = document.getElementById('btn-pause-restart') as HTMLButtonElement;

    this.victoryOverlay = document.getElementById('overlay-victory')!;
    this.victoryScoreEl = document.getElementById('victory-score')!;
    this.victoryBestEl = document.getElementById('victory-best')!;
    this.victoryMovesEl = document.getElementById('victory-moves')!;
    this.victoryTimeEl = document.getElementById('victory-time')!;
    this.replayBtn = document.getElementById('btn-replay') as HTMLButtonElement;

    this.renderer = new VelvetRenderer(this.canvas);
    this.layout = this.measureLayout();

    this.installDebugHook();
    void this.boot();
  }

  private measureLayout(): LayoutMetrics {
    const rect = this.stageEl.getBoundingClientRect();
    const w = Math.max(320, Math.round(rect.width || window.innerWidth));
    const h = Math.max(360, Math.round(rect.height || window.innerHeight - 120));
    const layout = computeLayout(w, h);
    this.appEl.setAttribute('data-layout', layout.mode);
    return layout;
  }

  /**
   * Strict YouTube Playables SDK initialization sequence:
   * 1. Read isAudioEnabled() and subscribe to system hooks (NO visibilitychange pause!).
   * 2. Render the first visual frame and signal firstFrameReady().
   * 3. Await loadData() and restore persisted scores.
   * 4. Bind UI/canvas interaction and signal gameReady().
   */
  private async boot(): Promise<void> {
    // 1. Audio state & SDK system hooks
    const initialAudio = ytSdk.isAudioEnabled();
    soundEngine.setHostAudioEnabled(initialAudio);
    this.updateAudioControls();

    ytSdk.onAudioEnabledChange((enabled) => {
      soundEngine.setHostAudioEnabled(enabled);
      this.updateAudioControls();
    });

    ytSdk.onPause(() => {
      this.handleHostPause();
    });

    ytSdk.onResume(() => {
      this.handleHostResume();
    });

    // 2. Render first visual frame before calling firstFrameReady()
    this.layout = this.measureLayout();
    this.updateHud();
    this.renderer.render(this.engine, this.layout, null);
    ytSdk.firstFrameReady();

    // 3. Await cloud/local saved data BEFORE allowing any saveData() writes
    const rawSave = await ytSdk.loadData();
    const saved = parseSavePayload(rawSave);
    this.bestScore = saved.bestScore;
    this.lastSentBestScore = saved.bestScore;
    this.wins = saved.wins;
    this.gamesPlayed = saved.gamesPlayed;
    this.updateHud();

    // 4. Bind interactions, launch loop, signal gameReady()
    this.bindEvents();
    this.isReady = true;
    this.lastFrameTs = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
    ytSdk.gameReady();
  }

  private bindEvents(): void {
    window.addEventListener('resize', () => {
      this.layout = this.measureLayout();
      this.renderer.render(this.engine, this.layout, this.dragVisual);
    });

    this.playBtn.addEventListener('click', () => {
      this.startFromTitle();
    });

    this.resumeBtn.addEventListener('click', () => {
      this.resumeManualPause();
    });

    this.pauseRestartBtn.addEventListener('click', () => {
      this.restartGame();
    });

    this.replayBtn.addEventListener('click', () => {
      this.restartGame();
    });

    this.pauseBtn.addEventListener('click', () => {
      this.toggleManualPause();
    });

    this.bgmBtn.addEventListener('click', () => {
      if (this.pausedByHost) return;
      soundEngine.toggleBgm();
      this.updateAudioControls();
    });

    this.undoBtn.addEventListener('click', () => {
      this.handleUndo();
    });

    this.hintBtn.addEventListener('click', () => {
      this.handleHint();
    });

    this.newDealBtn.addEventListener('click', () => {
      this.restartGame();
    });

    this.autoCompleteBtn.addEventListener('click', () => {
      this.startAutoComplete();
    });

    // Canvas pointer controls (both desktop mouse and mobile touch)
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);

    // Keyboard shortcuts
    window.addEventListener('keydown', this.onKeyDown);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.isReady || this.pausedByHost) return;

    if (this.phase === 'title') {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.startFromTitle();
      }
      return;
    }

    if (this.phase === 'victory') {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        this.restartGame();
      }
      return;
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      e.preventDefault();
      this.toggleManualPause();
      return;
    }

    if (this.phase !== 'playing') return;

    if (e.code === 'KeyH') {
      e.preventDefault();
      this.handleHint();
    } else if (e.code === 'KeyU' || (e.code === 'KeyZ' && (e.metaKey || e.ctrlKey || !e.shiftKey))) {
      e.preventDefault();
      this.handleUndo();
    }
  };

  private startFromTitle(): void {
    if (!this.isReady || this.pausedByHost || this.phase !== 'title') return;
    soundEngine.unlock();
    soundEngine.playStockDraw();
    this.phase = 'playing';
    this.gamesPlayed += 1;
    this.elapsedSeconds = 0;
    this.titleOverlay.classList.remove('is-open');
    this.updateHud();
    void this.persistProgress();
  }

  private restartGame(): void {
    // Strictly guarded against running while paused by YouTube Playables host!
    if (!this.isReady || this.pausedByHost) return;
    soundEngine.unlock();
    soundEngine.playRecycle();
    this.cancelDrag();
    this.autoCompleting = false;
    this.renderer.clearTransientEffects();
    this.engine.newDeal();
    this.elapsedSeconds = 0;
    this.gamesPlayed += 1;
    this.phase = 'playing';

    this.titleOverlay.classList.remove('is-open');
    this.pauseOverlay.classList.remove('is-open');
    this.victoryOverlay.classList.remove('is-open');
    soundEngine.setPaused(false);

    this.updateHud();
    void this.persistProgress();
    this.showToast('Fresh solvable hand dealt');
  }

  private toggleManualPause(): void {
    if (!this.isReady || this.pausedByHost) return;
    if (this.phase === 'playing') {
      this.cancelDrag();
      this.autoCompleting = false;
      this.phase = 'paused';
      soundEngine.setPaused(true);
      this.syncPauseOverlay();
      this.updateHud();
    } else if (this.phase === 'paused') {
      this.resumeManualPause();
    }
  }

  private resumeManualPause(): void {
    if (!this.isReady || this.pausedByHost || this.phase !== 'paused') return;
    this.phase = 'playing';
    this.pauseOverlay.classList.remove('is-open');
    soundEngine.setPaused(false);
    this.updateHud();
  }

  private handleHostPause(): void {
    if (!this.pausedByHost) {
      this.phaseBeforeHostPause = this.phase;
    }
    this.pausedByHost = true;
    this.cancelDrag();
    this.autoCompleting = false;
    this.phase = 'paused';
    soundEngine.setPaused(true);
    this.syncPauseOverlay();
    this.updateHud();
    this.updateAudioControls();
    void this.persistProgress();
  }

  private handleHostResume(): void {
    if (!this.pausedByHost) return;
    this.pausedByHost = false;
    this.phase = this.phaseBeforeHostPause;
    this.syncPauseOverlay();
    soundEngine.setPaused(this.phase === 'paused');
    this.updateHud();
    this.updateAudioControls();
  }

  private syncPauseOverlay(): void {
    if (this.pausedByHost) {
      this.pauseSubtext.textContent = 'Paused by YouTube Playables';
      // Hide & disable BOTH Resume and Restart buttons while host-paused
      this.resumeBtn.disabled = true;
      this.resumeBtn.hidden = true;
      this.resumeBtn.classList.add('is-hidden');
      this.pauseRestartBtn.disabled = true;
      this.pauseRestartBtn.hidden = true;
      this.pauseRestartBtn.classList.add('is-hidden');
      this.pauseActionsEl.classList.add('is-hidden');
      this.pauseOverlay.classList.add('is-open');
    } else if (this.phase === 'paused') {
      this.pauseSubtext.textContent = 'Your velvet hand is preserved.';
      this.resumeBtn.disabled = false;
      this.resumeBtn.hidden = false;
      this.resumeBtn.classList.remove('is-hidden');
      this.pauseRestartBtn.disabled = false;
      this.pauseRestartBtn.hidden = false;
      this.pauseRestartBtn.classList.remove('is-hidden');
      this.pauseActionsEl.classList.remove('is-hidden');
      this.pauseOverlay.classList.add('is-open');
    } else {
      this.resumeBtn.disabled = false;
      this.resumeBtn.hidden = false;
      this.resumeBtn.classList.remove('is-hidden');
      this.pauseRestartBtn.disabled = false;
      this.pauseRestartBtn.hidden = false;
      this.pauseRestartBtn.classList.remove('is-hidden');
      this.pauseActionsEl.classList.remove('is-hidden');
      this.pauseOverlay.classList.remove('is-open');
    }
  }

  private updateAudioControls(): void {
    const hostOn = soundEngine.isHostAudioEnabled();
    this.audioStatusEl.textContent = hostOn ? 'SFX ON' : 'MUTED';
    this.audioStatusEl.classList.toggle('is-muted', !hostOn);

    const bgmOn = hostOn && soundEngine.isBgmPreferred();
    this.bgmBtn.textContent = bgmOn ? 'BGM ON' : 'BGM OFF';
    this.bgmBtn.classList.toggle('is-active', bgmOn);
    this.bgmBtn.disabled = !hostOn || this.pausedByHost;
  }

  private updateHud(): void {
    this.scoreEl.textContent = String(this.engine.score);
    this.bestEl.textContent = String(this.bestScore);
    this.titleBestValue.textContent = String(this.bestScore);
    this.movesEl.textContent = String(this.engine.moves);
    this.renderTimerText();

    const controlsLocked = this.pausedByHost || this.phase !== 'playing';
    this.undoBtn.disabled = controlsLocked || !this.engine.canUndo || this.autoCompleting;
    this.hintBtn.disabled = controlsLocked || this.autoCompleting;
    this.newDealBtn.disabled = this.pausedByHost || this.phase === 'title';
    this.pauseBtn.disabled = this.pausedByHost || this.phase === 'title' || this.phase === 'victory';

    const showAuto = this.phase === 'playing' && !this.pausedByHost && this.engine.canAutoComplete;
    this.autoCompleteBtn.classList.toggle('is-hidden', !showAuto);
    this.autoCompleteBtn.disabled = !showAuto || this.autoCompleting;
  }

  private renderTimerText(): void {
    const secs = Math.floor(this.elapsedSeconds);
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    const formatted = `${m}:${s < 10 ? '0' : ''}${s}`;
    if (formatted !== this.lastTimerDisplay) {
      this.lastTimerDisplay = formatted;
      this.timerEl.textContent = formatted;
    }
  }

  private showToast(message: string): void {
    this.toastEl.textContent = message;
    this.toastEl.classList.add('is-visible');
    if (this.toastTimer !== null) {
      window.clearTimeout(this.toastTimer);
    }
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('is-visible');
      this.toastTimer = null;
    }, 2200);
  }

  private async persistProgress(): Promise<void> {
    const payload = JSON.stringify({
      bestScore: this.bestScore,
      wins: this.wins,
      gamesPlayed: this.gamesPlayed,
    });
    await ytSdk.saveData(payload);
  }

  private checkScoreMilestones(immediateReport = true): void {
    if (this.engine.score > this.bestScore) {
      this.bestScore = this.engine.score;
      if (immediateReport) {
        void this.persistProgress();
        if (this.bestScore > this.lastSentBestScore) {
          this.lastSentBestScore = this.bestScore;
          void ytSdk.sendScore(this.bestScore);
        }
      }
    }
  }

  // =========================================================================
  // Pointer Input: Smart One-Tap + Smooth Drag-and-Drop + Stock Draw
  // =========================================================================
  private clientToCanvas(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: clientX - rect.left,
      y: clientY - rect.top,
    };
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.isReady || this.pausedByHost || this.phase !== 'playing' || this.autoCompleting) {
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;

    soundEngine.unlock();
    const pt = this.clientToCanvas(e.clientX, e.clientY);
    const hit = hitTestBoard(pt.x, pt.y, this.layout, this.engine);
    if (!hit) return;

    this.renderer.clearHint();

    // Instant Stock tap
    if (hit.type === 'stock') {
      this.executeStockAction();
      return;
    }

    const cards = this.engine.getCardsForRef(hit);
    if (cards.length === 0) return;

    const cardRect = getPileCardRect(this.layout, this.engine, hit);
    this.pointer = {
      pointerId: e.pointerId,
      startX: pt.x,
      startY: pt.y,
      lastX: pt.x,
      lastY: pt.y,
      downTime: performance.now(),
      hit,
      cards,
      offsetX: pt.x - cardRect.x,
      offsetY: pt.y - cardRect.y,
      dragging: false,
    };
    try {
      this.canvas.setPointerCapture?.(e.pointerId);
    } catch {
      // Ignore synthetic PointerEvents without active OS pointer capture
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.pointer || e.pointerId !== this.pointer.pointerId) return;
    const pt = this.clientToCanvas(e.clientX, e.clientY);
    const dx = pt.x - this.pointer.startX;
    const dy = pt.y - this.pointer.startY;

    if (!this.pointer.dragging && Math.hypot(dx, dy) >= 7) {
      this.pointer.dragging = true;
      soundEngine.playCardSlide();
      this.canvas.style.cursor = 'grabbing';
      this.dragVisual = {
        from: this.pointer.hit,
        cards: this.pointer.cards,
        x: pt.x - this.pointer.offsetX,
        y: pt.y - this.pointer.offsetY,
        vx: 0,
        tilt: 0,
        hoverTarget: null,
      };
    }

    if (this.pointer.dragging && this.dragVisual) {
      const vx = pt.x - this.pointer.lastX;
      this.dragVisual.x = pt.x - this.pointer.offsetX;
      this.dragVisual.y = pt.y - this.pointer.offsetY;
      this.dragVisual.vx = vx;
      const targetTilt = Math.max(-0.085, Math.min(0.085, vx * 0.0045));
      this.dragVisual.tilt += (targetTilt - this.dragVisual.tilt) * 0.3;

      this.dragVisual.hoverTarget = findBestDropTarget(
        {
          x: this.dragVisual.x,
          y: this.dragVisual.y,
          w: this.layout.cardW,
          h: this.layout.cardH,
        },
        this.pointer.hit,
        this.pointer.cards.length,
        this.layout,
        this.engine,
      );
    }

    this.pointer.lastX = pt.x;
    this.pointer.lastY = pt.y;
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointer || e.pointerId !== this.pointer.pointerId) return;
    const active = this.pointer;
    const drag = this.dragVisual;
    this.pointer = null;
    this.dragVisual = null;
    this.canvas.style.cursor = 'default';

    if (this.pausedByHost || this.phase !== 'playing') return;

    if (active.dragging && drag) {
      const target =
        drag.hoverTarget ??
        findBestDropTarget(
          { x: drag.x, y: drag.y, w: this.layout.cardW, h: this.layout.cardH },
          active.hit,
          active.cards.length,
          this.layout,
          this.engine,
        );

      if (target) {
        this.performMoveWithAnimation(active.hit, target, { x: drag.x, y: drag.y });
      } else {
        // Ease smoothly back to origin
        const originRect = getPileCardRect(this.layout, this.engine, active.hit);
        soundEngine.playInvalid();
        this.renderer.spawnFlight({
          cards: active.cards,
          fromX: drag.x,
          fromY: drag.y,
          toX: originRect.x,
          toY: originRect.y,
          stepY: this.layout.defaultFaceUpStep,
          duration: 0.16,
          arcHeight: 8,
          startFaceUp: true,
          endFaceUp: true,
        });
      }
      return;
    }

    // Smart One-Tap / Click
    const smart = this.engine.findSmartMove(active.hit);
    if (smart && smart.type === 'move') {
      this.performMoveWithAnimation(smart.from, smart.to);
    } else if (active.cards.length > 0) {
      soundEngine.playInvalid();
      this.renderer.spawnWiggle(active.cards[0].id);
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.pointer && e.pointerId === this.pointer.pointerId) {
      this.cancelDrag();
    }
  };

  private cancelDrag(): void {
    this.pointer = null;
    this.dragVisual = null;
    this.canvas.style.cursor = 'default';
  }

  // =========================================================================
  // Core Solitaire Actions & Feedback
  // =========================================================================
  private executeStockAction(): void {
    const hadStock = this.engine.stock.length > 0;
    const res = this.engine.drawOrRecycleStock();
    if (!res.moved) {
      soundEngine.playInvalid();
      return;
    }

    if (hadStock && res.cardsMoved.length > 0) {
      soundEngine.playStockDraw();
      this.renderer.spawnFlight({
        cards: res.cardsMoved,
        fromX: this.layout.stockRect.x,
        fromY: this.layout.stockRect.y,
        toX: this.layout.wasteRect.x,
        toY: this.layout.wasteRect.y,
        stepY: 0,
        duration: 0.19,
        arcHeight: 16,
        flipMidway: true,
        startFaceUp: false,
        endFaceUp: true,
      });
    } else if (res.recycled) {
      soundEngine.playRecycle();
      const topRecycled = this.engine.stock[this.engine.stock.length - 1];
      if (topRecycled) {
        this.renderer.spawnFlight({
          cards: [topRecycled],
          fromX: this.layout.wasteRect.x,
          fromY: this.layout.wasteRect.y,
          toX: this.layout.stockRect.x,
          toY: this.layout.stockRect.y,
          stepY: 0,
          duration: 0.2,
          arcHeight: 14,
          flipMidway: true,
          startFaceUp: true,
          endFaceUp: false,
        });
      }
    }

    this.updateHud();
  }

  private performMoveWithAnimation(
    from: PileRef,
    to: PileRef,
    dragOrigin?: { x: number; y: number },
    isAutoComplete = false,
  ): MoveResult {
    const srcRect = dragOrigin
      ? { x: dragOrigin.x, y: dragOrigin.y, w: this.layout.cardW, h: this.layout.cardH }
      : getPileCardRect(this.layout, this.engine, from);
    const destRect = getDestinationLandingRect(this.layout, this.engine, to);

    const result = this.engine.executeMove(from, to);
    if (!result.moved) return result;

    this.renderer.clearHint();

    const isFoundation = to.type === 'foundation';
    const topMoved = result.cardsMoved[0];
    const destCx = destRect.x + destRect.w * 0.5;
    const destCy = destRect.y + destRect.h * 0.5;

    if (!dragOrigin) {
      soundEngine.playCardSlide();
    }

    this.renderer.spawnFlight({
      cards: result.cardsMoved,
      fromX: srcRect.x,
      fromY: srcRect.y,
      toX: destRect.x,
      toY: destRect.y,
      stepY: this.layout.defaultFaceUpStep,
      duration: dragOrigin ? 0.12 : isAutoComplete ? 0.18 : 0.21,
      arcHeight: dragOrigin ? 6 : isFoundation ? 26 : 16,
      startFaceUp: true,
      endFaceUp: true,
      onComplete: () => {
        if (isFoundation && topMoved) {
          soundEngine.playFoundationChime(topMoved.rank);
          this.renderer.spawnPop(topMoved.id, topMoved.rank === 13 ? 0.12 : 0.075);
          this.renderer.spawnGoldBurst(
            destCx,
            destCy,
            topMoved.rank === 13 ? 28 : 12,
            topMoved.rank === 13,
          );
        } else {
          soundEngine.playCardSnap();
        }
      },
    });

    if (result.flippedCard && result.flippedColumn !== null) {
      soundEngine.playCardFlip();
      this.renderer.spawnFlip(result.flippedCard.id);
      const flippedRect = getPileCardRect(this.layout, this.engine, {
        type: 'tableau',
        index: result.flippedColumn,
        cardIndex: this.engine.tableau[result.flippedColumn].length - 1,
      });
      this.renderer.spawnScorePopup(flippedRect.x + flippedRect.w * 0.5, flippedRect.y + 10, 5);
    }

    // Score popup at destination (exclude flip +5 already shown on source column if both happened)
    const moveOnlyScore = result.flippedCard ? result.scoreDelta - 5 : result.scoreDelta;
    if (moveOnlyScore > 0) {
      this.renderer.spawnScorePopup(destCx, destRect.y + 8, moveOnlyScore, result.won);
    }

    if (result.won) {
      this.handleVictory();
    } else {
      this.checkScoreMilestones(!isAutoComplete);
      if (this.engine.canAutoComplete && !this.autoCompleting) {
        this.showToast('All cards revealed — Auto-Complete ready!');
      }
      this.updateHud();
    }

    return result;
  }

  private handleUndo(): void {
    if (!this.isReady || this.pausedByHost || this.phase !== 'playing' || this.autoCompleting) {
      return;
    }
    if (!this.engine.canUndo) return;
    soundEngine.unlock();
    this.renderer.clearHint();
    this.engine.undo();
    soundEngine.playUndo();
    this.updateHud();
  }

  private handleHint(): void {
    if (!this.isReady || this.pausedByHost || this.phase !== 'playing' || this.autoCompleting) {
      return;
    }
    soundEngine.unlock();
    const hint = this.engine.computeBestHint();
    if (!hint) {
      soundEngine.playInvalid();
      this.showToast('No legal moves found — try Undo or New Deal');
      return;
    }
    soundEngine.playHint();
    this.renderer.showHint(hint);
  }

  private startAutoComplete(): void {
    if (
      !this.isReady ||
      this.pausedByHost ||
      this.phase !== 'playing' ||
      !this.engine.canAutoComplete ||
      this.autoCompleting
    ) {
      return;
    }
    soundEngine.unlock();
    this.renderer.clearHint();
    this.autoCompleting = true;
    this.autoCompleteCooldown = 0;
    this.updateHud();
  }

  private handleVictory(): void {
    this.autoCompleting = false;
    this.phase = 'victory';
    this.wins += 1;
    if (this.engine.score > this.bestScore) {
      this.bestScore = this.engine.score;
    }

    // Save cloud data and report exact best score integer
    void this.persistProgress();
    if (this.bestScore > 0) {
      this.lastSentBestScore = this.bestScore;
      void ytSdk.sendScore(this.bestScore);
    }

    soundEngine.playVictoryFanfare();
    this.renderer.startVictoryCascade(this.engine, this.layout);

    this.victoryScoreEl.textContent = String(this.engine.score);
    this.victoryBestEl.textContent = String(this.bestScore);
    this.victoryMovesEl.textContent = String(this.engine.moves);
    this.renderTimerText();
    this.victoryTimeEl.textContent = this.lastTimerDisplay;

    this.victoryOverlay.classList.add('is-open');
    this.updateHud();
  }

  // =========================================================================
  // Main Frame Loop
  // =========================================================================
  private loop = (ts: number): void => {
    const dt = Math.min(0.05, Math.max(0, (ts - this.lastFrameTs) / 1000));
    this.lastFrameTs = ts;

    if (!this.pausedByHost && this.phase === 'playing') {
      this.elapsedSeconds += dt;
      this.renderTimerText();

      if (this.autoCompleting) {
        this.autoCompleteCooldown -= dt;
        if (this.autoCompleteCooldown <= 0) {
          const next = this.engine.getNextAutoCompleteMove();
          if (next && next.type === 'move') {
            this.performMoveWithAnimation(next.from, next.to, undefined, true);
            this.autoCompleteCooldown = 0.08;
          } else {
            this.autoCompleting = false;
            this.updateHud();
          }
        }
      }
    }

    // Damp drag tilt gently toward 0 when holding still
    if (this.dragVisual) {
      this.dragVisual.tilt *= Math.pow(0.001, dt);
    }

    if (!this.pausedByHost && this.phase !== 'paused') {
      this.renderer.update(dt, this.layout);
    }

    this.renderer.render(this.engine, this.layout, this.dragVisual);
    this.rafId = requestAnimationFrame(this.loop);
  };

  // =========================================================================
  // Playwright Verification & Debug Contract (`window.__gameDebug`)
  // =========================================================================
  private planToClientHint(plan: MovePlan | null): HintClientCoords | null {
    if (!plan) return null;
    const origin = this.renderer.getCanvasClientOrigin();
    const fromPt = getClickableCenter(this.layout, this.engine, plan.from);
    const toPt =
      plan.type === 'stock'
        ? getClickableCenter(this.layout, this.engine, { type: 'waste', index: 0 })
        : getClickableCenter(this.layout, this.engine, plan.to);

    return {
      type: plan.type,
      fromX: Math.round(origin.x + fromPt.x),
      fromY: Math.round(origin.y + fromPt.y),
      toX: Math.round(origin.x + toPt.x),
      toY: Math.round(origin.y + toPt.y),
    };
  }

  private installDebugHook(): void {
    window.__gameDebug = (): GameDebugSnapshot => {
      const origin = this.renderer.getCanvasClientOrigin();
      const stockCenter = getClickableCenter(this.layout, this.engine, { type: 'stock', index: 0 });
      const bestHint = this.engine.computeBestHint();

      return {
        phase: this.phase,
        score: this.engine.score,
        bestScore: this.bestScore,
        moves: this.engine.moves,
        foundationCount: this.engine.foundationCount,
        stockCount: this.engine.stock.length,
        wasteCount: this.engine.waste.length,
        canAutoComplete: this.engine.canAutoComplete,
        stockClientPos: {
          x: Math.round(origin.x + stockCenter.x),
          y: Math.round(origin.y + stockCenter.y),
        },
        hintMove: this.planToClientHint(bestHint),
        pausedByHost: this.pausedByHost,
        layoutMode: this.layout.mode,
      };
    };
  }

  public destroy(): void {
    cancelAnimationFrame(this.rafId);
  }
}

new VelvetSolitaireApp();
