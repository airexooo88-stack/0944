export class Menu {
  private root: HTMLDivElement;
  public onStart: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    const el = document.createElement('div');
    el.className = 'menu';
    el.innerHTML = `
      <div class="menu__inner">
        <div class="menu__title">NIGHTDRIFT</div>
        <div class="menu__sub">Arcade Racing · v0.1</div>
        <div class="menu__divider"></div>
        <button class="menu__cta" data-act="start">Start Race</button>
        <div class="menu__hint">
          <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> &nbsp;or&nbsp; <kbd>↑</kbd><kbd>←</kbd><kbd>↓</kbd><kbd>→</kbd> drive<br />
          <kbd>Space</kbd> handbrake · <kbd>R</kbd> respawn · <kbd>Enter</kbd> start
        </div>
      </div>
    `;
    parent.appendChild(el);
    this.root = el;
    el.querySelector<HTMLButtonElement>('[data-act="start"]')!.addEventListener('click', () => {
      this.onStart?.();
    });
  }

  public show(): void {
    this.root.classList.remove('hidden');
  }
  public hide(): void {
    this.root.classList.add('hidden');
  }
}
