import { Track } from '@/scene/Track';
import { Vehicle } from '@/vehicle/Vehicle';

export type RacePhase = 'menu' | 'countdown' | 'racing' | 'finished';

interface RacerStatus {
  vehicle: Vehicle;
  isPlayer: boolean;
  /** 0..N-1, currently EXPECTED checkpoint index. */
  nextCheckpoint: number;
  /** Increases each time the start line is crossed in proper direction. */
  lap: number;
  /** Continuous progress in laps + curve-u, used for ordering. */
  progress: number;
  finished: boolean;
  finishTimeMs: number;
  lastU: number;
}

/**
 * Tracks the full race lifecycle:
 *   - phase machine: menu → countdown → racing → finished
 *   - checkpoint validation (prevents shortcuts)
 *   - lap counting & finishing positions
 *   - per-racer continuous progress for live leaderboard
 *
 * Pure logic; no rendering. UI reads from `getStandings()`.
 */
export class RaceState {
  public phase: RacePhase = 'menu';
  public countdownMs = 0;
  public elapsedMs = 0;
  public readonly totalLaps: number;

  private readonly racers: RacerStatus[] = [];
  private playerIdx = -1;

  constructor(private track: Track, totalLaps: number) {
    this.totalLaps = totalLaps;
  }

  public registerPlayer(v: Vehicle): void {
    this.playerIdx = this.racers.length;
    this.racers.push(this.makeStatus(v, true));
  }

  public registerAI(v: Vehicle): void {
    this.racers.push(this.makeStatus(v, false));
  }

  private makeStatus(v: Vehicle, isPlayer: boolean): RacerStatus {
    const proj = this.track.projectPoint(v.position);
    return {
      vehicle: v,
      isPlayer,
      nextCheckpoint: 0,
      lap: 0,
      progress: 0,
      finished: false,
      finishTimeMs: 0,
      lastU: proj.u,
    };
  }

  public get player(): RacerStatus {
    return this.racers[this.playerIdx];
  }

  public startCountdown(durationMs = 3500): void {
    this.phase = 'countdown';
    this.countdownMs = durationMs;
    this.elapsedMs = 0;
    for (const r of this.racers) {
      r.lap = 0;
      r.nextCheckpoint = 0;
      r.progress = 0;
      r.finished = false;
      r.finishTimeMs = 0;
      r.lastU = this.track.projectPoint(r.vehicle.position).u;
    }
  }

  /**
   * Advance race state. Returns whether the phase changed this tick.
   */
  public update(dt: number): boolean {
    let phaseChanged = false;
    if (this.phase === 'countdown') {
      this.countdownMs -= dt * 1000;
      if (this.countdownMs <= 0) {
        this.phase = 'racing';
        this.countdownMs = 0;
        phaseChanged = true;
      }
      return phaseChanged;
    }
    if (this.phase !== 'racing') return phaseChanged;

    this.elapsedMs += dt * 1000;

    for (const r of this.racers) {
      if (r.finished) continue;
      this.advanceRacer(r);
    }

    if (this.player && this.player.finished) {
      this.phase = 'finished';
      phaseChanged = true;
    }
    return phaseChanged;
  }

  private advanceRacer(r: RacerStatus): void {
    const proj = this.track.projectPoint(r.vehicle.position);
    const checkpoints = this.track.checkpoints;
    const N = checkpoints.length;

    // Checkpoint validation: when we cross the expected checkpoint plane in
    // the forward direction, advance.
    const cp = checkpoints[r.nextCheckpoint];
    const dx = r.vehicle.position.x - cp.position.x;
    const dz = r.vehicle.position.z - cp.position.z;
    const planeDist = dx * cp.forward.x + dz * cp.forward.z;
    const sideDist = Math.hypot(dx, dz);
    if (planeDist > 0 && planeDist < 6 && sideDist < this.track.width * 0.9) {
      // crossed
      r.nextCheckpoint = (r.nextCheckpoint + 1) % N;
    }

    // Lap detection: when nextCheckpoint wraps from N-1 → 0 and we crossed
    // the start line forward. Simpler: detect u jumping from ~1 down to ~0
    // while we have hit the last checkpoint.
    if (r.nextCheckpoint === 0 && r.lastU > 0.85 && proj.u < 0.15) {
      r.lap += 1;
      if (r.lap >= this.totalLaps) {
        r.finished = true;
        r.finishTimeMs = this.elapsedMs;
      }
    }

    r.lastU = proj.u;
    // Continuous progress for ordering (lap + arc fraction).
    r.progress = r.lap + proj.u;
  }

  /** Sorted by progress descending; finished racers first by finish time. */
  public getStandings(): { idx: number; isPlayer: boolean; lap: number; progress: number; finished: boolean; finishTimeMs: number }[] {
    const out = this.racers.map((r, idx) => ({
      idx,
      isPlayer: r.isPlayer,
      lap: r.lap,
      progress: r.progress,
      finished: r.finished,
      finishTimeMs: r.finishTimeMs,
    }));
    out.sort((a, b) => {
      if (a.finished && b.finished) return a.finishTimeMs - b.finishTimeMs;
      if (a.finished) return -1;
      if (b.finished) return 1;
      return b.progress - a.progress;
    });
    return out;
  }

  public getPlayerPosition(): { pos: number; total: number } {
    const standings = this.getStandings();
    const total = standings.length;
    const idx = standings.findIndex((s) => s.isPlayer);
    return { pos: idx >= 0 ? idx + 1 : total, total };
  }

  public getRacers(): readonly RacerStatus[] {
    return this.racers;
  }
}
