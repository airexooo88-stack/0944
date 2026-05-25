import { formatTime } from './Hud';

export class FinishOverlay {
  private root: HTMLDivElement;
  private posEl: HTMLDivElement;
  private timeEl: HTMLDivElement;
  public onRestart: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    const el = document.createElement('div');
    el.className = 'finish';
    el.innerHTML = `
      <div class="finish__inner">
        <div class="finish__title">Finished</div>
        <div class="finish__pos" data-el="pos">1st</div>
        <div class="finish__time" data-el="time">00:00.00</div>
        <button class="finish__cta" data-act="restart">Race Again</button>
      </div>
    `;
    parent.appendChild(el);
    this.root = el;
    this.posEl = el.querySelector<HTMLDivElement>('[data-el="pos"]')!;
    this.timeEl = el.querySelector<HTMLDivElement>('[data-el="time"]')!;
    el.querySelector<HTMLButtonElement>('[data-act="restart"]')!.addEventListener('click', () => {
      this.onRestart?.();
    });
  }

  public show(position: number, total: number, timeMs: number): void {
    this.posEl.textContent = ordinal(position) + (total > 1 ? ` of ${total}` : '');
    this.timeEl.textContent = formatTime(timeMs);
    this.root.classList.add('show');
  }
  public hide(): void {
    this.root.classList.remove('show');
  }
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
