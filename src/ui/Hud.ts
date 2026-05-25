/**
 * Vanilla DOM HUD. Detached from THREE — game writes numbers, HUD renders.
 */

export interface HudData {
  speedKmh: number;
  lap: number;
  totalLaps: number;
  position: number;
  totalRacers: number;
  raceTimeMs: number;
  drifting: boolean;
}

export class Hud {
  private root: HTMLDivElement;
  private speedEl: HTMLSpanElement;
  private gearEl: HTMLSpanElement;
  private lapEl: HTMLSpanElement;
  private posEl: HTMLSpanElement;
  private timeEl: HTMLSpanElement;
  private countdownEl: HTMLDivElement;
  private lastCountdownValue: string | null = null;

  constructor(parent: HTMLElement) {
    const root = document.createElement('div');
    root.className = 'hud';
    root.innerHTML = `
      <div class="hud__lap">
        <div class="hud__lap-label">Lap</div>
        <div><span class="hud__lap-value" data-el="lap">1</span><span style="opacity:.5"> / </span><span data-el="laps">3</span></div>
      </div>
      <div class="hud__time">
        <span class="hud__time-label">Race time</span>
        <span data-el="time">00:00.00</span>
      </div>
      <div class="hud__position">
        <div class="hud__position-label">Position</div>
        <div><span class="hud__position-value" data-el="pos">1</span><span style="opacity:.5"> / </span><span data-el="totalRacers">2</span></div>
      </div>
      <div class="hud__gear" data-el="gear">DRIVE</div>
      <div class="hud__speed">
        <span class="hud__speed-value" data-el="speed">0</span>
        <span class="hud__speed-unit">km / h</span>
      </div>
      <div class="hud__countdown" data-el="countdown"></div>
    `;
    parent.appendChild(root);
    this.root = root;
    this.speedEl = root.querySelector<HTMLSpanElement>('[data-el="speed"]')!;
    this.gearEl = root.querySelector<HTMLSpanElement>('[data-el="gear"]')!;
    this.lapEl = root.querySelector<HTMLSpanElement>('[data-el="lap"]')!;
    this.posEl = root.querySelector<HTMLSpanElement>('[data-el="pos"]')!;
    this.timeEl = root.querySelector<HTMLSpanElement>('[data-el="time"]')!;
    this.countdownEl = root.querySelector<HTMLDivElement>('[data-el="countdown"]')!;
    root.querySelector('[data-el="laps"]')!.textContent = '3';
    root.querySelector('[data-el="totalRacers"]')!.textContent = '2';
  }

  public setTotals(totalLaps: number, totalRacers: number): void {
    this.root.querySelector('[data-el="laps"]')!.textContent = String(totalLaps);
    this.root.querySelector('[data-el="totalRacers"]')!.textContent = String(totalRacers);
  }

  public show(): void {
    this.root.classList.add('visible');
  }
  public hide(): void {
    this.root.classList.remove('visible');
  }

  public update(d: HudData): void {
    this.speedEl.textContent = String(Math.max(0, Math.round(d.speedKmh)));
    this.gearEl.textContent = d.drifting ? 'DRIFT' : 'DRIVE';
    this.lapEl.textContent = String(Math.min(d.lap + 1, d.totalLaps));
    this.posEl.textContent = String(d.position);
    this.timeEl.textContent = formatTime(d.raceTimeMs);
  }

  /** Set countdown digit (3/2/1/GO). Pass null to clear. */
  public setCountdown(label: string | null): void {
    if (label === this.lastCountdownValue) return;
    this.lastCountdownValue = label;
    if (label === null) {
      this.countdownEl.classList.remove('show');
      this.countdownEl.textContent = '';
      return;
    }
    this.countdownEl.textContent = label;
    this.countdownEl.classList.remove('show');
    // force reflow to restart animation
    void this.countdownEl.offsetWidth;
    this.countdownEl.classList.add('show');
  }
}

function formatTime(ms: number): string {
  const totalSec = ms / 1000;
  const m = Math.floor(totalSec / 60);
  const s = Math.floor(totalSec - m * 60);
  const cs = Math.floor((totalSec - Math.floor(totalSec)) * 100);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export { formatTime };
