/**
 * Keyboard input → normalized driving inputs.
 * Pad-ready: gamepad polling can plug into the same `state` shape later.
 */
export interface DrivingInput {
  /** -1 brake/reverse, +1 throttle */
  throttle: number;
  /** -1 left, +1 right (steering target, raw — controller smooths it) */
  steer: number;
  /** 0..1 handbrake (binary in current build) */
  handbrake: number;
  /** Edge-triggered: was Enter/Space pressed this frame */
  startPressedEdge: boolean;
  /** Edge-triggered: was R pressed this frame */
  resetPressedEdge: boolean;
}

export class InputManager {
  private keys = new Set<string>();
  private startEdge = false;
  private resetEdge = false;
  private bound = false;

  public readonly state: DrivingInput = {
    throttle: 0,
    steer: 0,
    handbrake: 0,
    startPressedEdge: false,
    resetPressedEdge: false,
  };

  public attach(): void {
    if (this.bound) return;
    this.bound = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  public detach(): void {
    if (!this.bound) return;
    this.bound = false;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  /** Must be called once per frame to refresh derived state. */
  public update(): void {
    const up = this.keys.has('KeyW') || this.keys.has('ArrowUp');
    const down = this.keys.has('KeyS') || this.keys.has('ArrowDown');
    const left = this.keys.has('KeyA') || this.keys.has('ArrowLeft');
    const right = this.keys.has('KeyD') || this.keys.has('ArrowRight');
    const handbrake = this.keys.has('Space') || this.keys.has('ShiftLeft');

    this.state.throttle = (up ? 1 : 0) - (down ? 1 : 0);
    this.state.steer = (right ? 1 : 0) - (left ? 1 : 0);
    this.state.handbrake = handbrake ? 1 : 0;
    this.state.startPressedEdge = this.startEdge;
    this.state.resetPressedEdge = this.resetEdge;
    this.startEdge = false;
    this.resetEdge = false;
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.repeat) return;
    // Avoid scrolling when arrow keys / space are held
    if (
      e.code === 'Space' ||
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    this.keys.add(e.code);
    if (e.code === 'Enter' || e.code === 'Space') this.startEdge = true;
    if (e.code === 'KeyR') this.resetEdge = true;
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
  };
}
