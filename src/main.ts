import { Game } from '@/core/Game';
import './styles/main.css';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('ui-root');
  if (!canvas || !uiRoot) {
    throw new Error('Required DOM elements missing (#game-canvas, #ui-root)');
  }
  const game = new Game(canvas, uiRoot);
  game.start();

  // Expose for debugging in dev tools without leaking globally in types.
  (window as unknown as { __NIGHTDRIFT__?: Game }).__NIGHTDRIFT__ = game;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}
