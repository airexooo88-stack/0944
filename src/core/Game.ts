import * as THREE from 'three';
import { GAME_CONFIG } from './config';
import { GameClock } from './GameClock';
import { SceneManager } from '@/scene/SceneManager';
import { Track } from '@/scene/Track';
import { Environment } from '@/scene/Environment';
import { Vehicle, VehicleInput } from '@/vehicle/Vehicle';
import { ChaseCamera } from '@/camera/ChaseCamera';
import { InputManager } from '@/input/InputManager';
import { AIDriver, AIProfile } from '@/ai/AIDriver';
import { RaceState } from '@/state/RaceState';
import { Hud } from '@/ui/Hud';
import { Menu } from '@/ui/Menu';
import { FinishOverlay } from '@/ui/FinishOverlay';
import { PostFX } from '@/postfx/PostFX';

/**
 * Top-level orchestrator. Wires:
 *   renderer ↔ scene ↔ camera ↔ post-fx
 *   input → player vehicle physics
 *   AI    → AI vehicle physics
 *   race-state ↔ UI
 *
 * Game loop:
 *   - variable-time render + UI update
 *   - fixed-step physics (default 120 Hz) for stable handling
 */
export class Game {
  private renderer: THREE.WebGLRenderer;
  private sceneManager: SceneManager;
  private track: Track;
  private environment: Environment;
  private chaseCam: ChaseCamera;
  private postFX: PostFX;

  private input = new InputManager();
  private playerVehicle: Vehicle;
  private aiDrivers: AIDriver[] = [];

  private raceState: RaceState;
  private menu: Menu;
  private hud: Hud;
  private finishOverlay: FinishOverlay;

  private clock = new GameClock(120, 6);
  private raf = 0;
  private running = false;
  private aiInput: VehicleInput = { throttle: 0, steer: 0, handbrake: 0 };

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);

    this.sceneManager = new SceneManager();
    this.track = new Track();
    this.environment = new Environment(this.track);
    this.sceneManager.scene.add(this.track.object);
    this.sceneManager.scene.add(this.environment.object);

    // Player
    this.playerVehicle = new Vehicle(GAME_CONFIG.vehicle.bodyColor, true);
    this.sceneManager.scene.add(this.playerVehicle.object);

    // AI: single opponent for the first vertical slice. Easy to scale up.
    const aiProfile: AIProfile = { skill: 0.78, speedFactor: 0.82, lineBias: 0.35 };
    const ai = new Vehicle(GAME_CONFIG.vehicle.aiBodyColors[0], true);
    this.aiDrivers.push(new AIDriver(ai, this.track, aiProfile));
    this.sceneManager.scene.add(ai.object);

    // Camera + post-fx
    this.chaseCam = new ChaseCamera(window.innerWidth / window.innerHeight);
    this.postFX = new PostFX(this.renderer, this.sceneManager.scene, this.chaseCam.camera);
    this.postFX.setSize(
      window.innerWidth,
      window.innerHeight,
      Math.min(window.devicePixelRatio, 1.75),
    );

    // Race state + UI
    this.raceState = new RaceState(this.track, GAME_CONFIG.track.laps);
    this.raceState.registerPlayer(this.playerVehicle);
    for (const ai2 of this.aiDrivers) this.raceState.registerAI(ai2.vehicle);

    this.menu = new Menu(uiRoot);
    this.hud = new Hud(uiRoot);
    this.finishOverlay = new FinishOverlay(uiRoot);
    this.hud.setTotals(GAME_CONFIG.track.laps, this.raceState.getRacers().length);

    this.menu.onStart = () => this.startRace();
    this.finishOverlay.onRestart = () => this.startRace();

    this.resetGrid();
    this.input.attach();
    window.addEventListener('resize', this.onResize);
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.menu.show();
    this.chaseCam.snapTo(this.playerVehicle);
    const loop = (now: number) => {
      if (!this.running) return;
      this.raf = requestAnimationFrame(loop);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  public dispose(): void {
    this.running = false;
    cancelAnimationFrame(this.raf);
    this.input.detach();
    window.removeEventListener('resize', this.onResize);
    this.renderer.dispose();
  }

  // ─────────────────────────────────────────────────────────────────
  //  Loop
  // ─────────────────────────────────────────────────────────────────
  private frame(now: number): void {
    const { dt, fixedDt, steps } = this.clock.tick(now);
    this.input.update();

    // Menu-only Enter shortcut to start race
    if (this.raceState.phase === 'menu' && this.input.state.startPressedEdge) {
      this.startRace();
    }
    // R to respawn during racing
    if (
      (this.raceState.phase === 'racing' || this.raceState.phase === 'countdown') &&
      this.input.state.resetPressedEdge
    ) {
      this.respawnPlayer();
    }

    // ── Physics (fixed timestep) ─────────────────────────────────
    const isCountdown = this.raceState.phase === 'countdown';
    const isRacing = this.raceState.phase === 'racing';

    if (steps > 0) {
      for (let s = 0; s < steps; s++) {
        // AI compute uses fixedDt
        if (isCountdown || isRacing) {
          for (const ai of this.aiDrivers) {
            const aiInput = ai.computeInput(fixedDt);
            if (isCountdown) {
              aiInput.throttle = 0;
              aiInput.steer = 0;
              aiInput.handbrake = 1;
            }
            ai.vehicle.step(aiInput, fixedDt);
          }
          // Player
          const playerInput: VehicleInput = isCountdown
            ? { throttle: 0, steer: 0, handbrake: 1 }
            : {
                throttle: this.input.state.throttle,
                steer: this.input.state.steer,
                handbrake: this.input.state.handbrake,
              };
          this.playerVehicle.step(playerInput, fixedDt);
        }
        this.raceState.update(fixedDt);
      }
    }

    // ── Visual sync ──────────────────────────────────────────────
    this.playerVehicle.syncTransform();
    for (const ai of this.aiDrivers) ai.vehicle.syncTransform();
    this.chaseCam.update(this.playerVehicle, dt);

    // ── UI ───────────────────────────────────────────────────────
    this.updateUI();

    // ── Render ───────────────────────────────────────────────────
    this.postFX.render(dt);
    // dt unused below
    void this.aiInput;
  }

  private updateUI(): void {
    if (this.raceState.phase === 'menu') {
      this.hud.hide();
      this.finishOverlay.hide();
      this.menu.show();
      this.hud.setCountdown(null);
      return;
    }
    this.menu.hide();
    this.hud.show();

    if (this.raceState.phase === 'countdown') {
      const ms = this.raceState.countdownMs;
      const s = Math.ceil(ms / 1000);
      const label = s > 0 ? String(s) : 'GO!';
      this.hud.setCountdown(label);
    } else if (this.raceState.phase === 'racing') {
      // Hide countdown shortly after start
      if (this.raceState.elapsedMs > 900) this.hud.setCountdown(null);
    } else if (this.raceState.phase === 'finished') {
      this.hud.setCountdown(null);
      const player = this.raceState.player;
      const { pos, total } = this.raceState.getPlayerPosition();
      this.finishOverlay.show(pos, total, player.finishTimeMs);
    }

    const player = this.raceState.player;
    const { pos, total } = this.raceState.getPlayerPosition();
    this.hud.update({
      speedKmh: this.playerVehicle.speedKmh,
      lap: player.lap,
      totalLaps: this.raceState.totalLaps,
      position: pos,
      totalRacers: total,
      raceTimeMs: this.raceState.elapsedMs,
      drifting: this.playerVehicle.drifting,
    });
  }

  // ─────────────────────────────────────────────────────────────────
  //  Race lifecycle
  // ─────────────────────────────────────────────────────────────────
  private startRace(): void {
    this.resetGrid();
    this.finishOverlay.hide();
    this.menu.hide();
    this.raceState.startCountdown(3500);
    this.chaseCam.snapTo(this.playerVehicle);
  }

  private resetGrid(): void {
    const start = this.track.start;
    const back = new THREE.Vector3(Math.sin(start.yaw), 0, Math.cos(start.yaw));
    const right = new THREE.Vector3(back.z, 0, -back.x);

    // Player on right grid slot, AI on left, both slightly behind start line.
    const playerPos = start.position.clone()
      .addScaledVector(back, -4)
      .addScaledVector(right, 2);
    const aiPos = start.position.clone()
      .addScaledVector(back, -6)
      .addScaledVector(right, -2);

    this.playerVehicle.setPose(playerPos, start.yaw);
    if (this.aiDrivers[0]) this.aiDrivers[0].vehicle.setPose(aiPos, start.yaw);
  }

  private respawnPlayer(): void {
    const proj = this.track.projectPoint(this.playerVehicle.position);
    const sample = this.track.sampleAt(proj.u);
    // place 2m back along centerline, facing tangent
    const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    const back = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const pos = sample.position.clone().addScaledVector(back, -2);
    pos.y = 0;
    this.playerVehicle.setPose(pos, yaw);
    this.chaseCam.snapTo(this.playerVehicle);
  }

  private onResize = (): void => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio, 1.75);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.chaseCam.resize(w / h);
    this.postFX.setSize(w, h, pr);
  };
}
