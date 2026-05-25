import * as THREE from 'three';
import { GAME_CONFIG } from '@/core/config';
import { wrap01 } from '@/core/math';

export interface TrackSampleResult {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  normal: THREE.Vector3;
  /** signed-perp from track centerline (positive = right) */
  signedOffset: number;
  /** longitudinal arc length along centerline */
  arc: number;
}

export interface SpawnTransform {
  position: THREE.Vector3;
  forward: THREE.Vector3;
  yaw: number;
}

/**
 * Closed Catmull-Rom track. Produces:
 *   - centerline curve  (logic / AI)
 *   - extruded surface  (rendering)
 *   - kerb decoration   (visual landmarks)
 *   - start/finish gate (logic + visual)
 *   - checkpoints       (lap validation)
 *
 * Coordinate system: Y is up. Track lies on XZ plane.
 */
export class Track {
  public readonly object = new THREE.Group();
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly length: number;
  public readonly width: number;

  /** Pre-sampled centerline for fast lookups (binary search over arc). */
  private readonly samples: { p: THREE.Vector3; t: THREE.Vector3; arc: number }[];
  private readonly tArc: number[];

  /** Indices into samples that act as forward-direction gates. */
  public readonly checkpoints: { position: THREE.Vector3; forward: THREE.Vector3; t: number }[] = [];

  /** Start/finish line plane. */
  public readonly start: SpawnTransform;

  constructor() {
    this.width = GAME_CONFIG.track.width;
    // ── Control points: a flowing, asymmetric circuit with a long straight
    //    and a tight chicane / sweepers. Numbers chosen by hand.
    const ctrl = [
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(60, 0, -20),
      new THREE.Vector3(110, 0, -10),
      new THREE.Vector3(150, 0, 30),
      new THREE.Vector3(150, 0, 90),
      new THREE.Vector3(120, 0, 130),
      new THREE.Vector3(60, 0, 140),
      new THREE.Vector3(0, 0, 130),
      new THREE.Vector3(-50, 0, 145),
      new THREE.Vector3(-110, 0, 130),
      new THREE.Vector3(-140, 0, 90),
      new THREE.Vector3(-130, 0, 40),
      new THREE.Vector3(-85, 0, 25),
      new THREE.Vector3(-60, 0, 0),
      new THREE.Vector3(-30, 0, -10),
    ];

    this.curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal', 0.5);
    this.length = this.curve.getLength();

    const N = GAME_CONFIG.track.segments;
    this.samples = new Array(N + 1);
    this.tArc = new Array(N + 1);
    let arc = 0;
    let prev: THREE.Vector3 | null = null;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = this.curve.getPointAt(u);
      const t = this.curve.getTangentAt(u).normalize();
      if (prev) arc += p.distanceTo(prev);
      prev = p;
      this.samples[i] = { p, t, arc };
      this.tArc[i] = u;
    }

    this.buildSurface();
    this.buildKerbsAndLines();
    this.buildStartFinishGate();

    // Checkpoints: 8 spaced around the loop, in forward order.
    const cpCount = 8;
    for (let i = 0; i < cpCount; i++) {
      const u = (i + 0.5) / cpCount; // offset so #0 isn't on start line
      const p = this.curve.getPointAt(u);
      const t = this.curve.getTangentAt(u).normalize();
      this.checkpoints.push({ position: p.clone(), forward: t.clone(), t: u });
    }

    // Start transform: a hair behind u=0, facing tangent direction
    const startU = 1 - 6 / this.length;
    const startP = this.curve.getPointAt(wrap01(startU));
    const startT = this.curve.getTangentAt(wrap01(startU)).normalize();
    this.start = {
      position: startP.clone(),
      forward: startT.clone(),
      yaw: Math.atan2(startT.x, startT.z),
    };
  }

  /** Sample centerline by global u in [0..1). */
  public sampleAt(u: number): TrackSampleResult {
    const uu = wrap01(u);
    const p = this.curve.getPointAt(uu);
    const t = this.curve.getTangentAt(uu).normalize();
    const n = new THREE.Vector3(t.z, 0, -t.x); // right-hand normal on XZ plane
    return {
      position: p,
      tangent: t,
      normal: n,
      signedOffset: 0,
      arc: uu * this.length,
    };
  }

  /**
   * For a world point: find nearest curve param (u), signed lateral offset
   * (positive = right of forward direction), and forward arc length.
   * Uses pre-sampled array + a small refinement.
   */
  public projectPoint(world: THREE.Vector3): { u: number; arc: number; lateral: number; forward: THREE.Vector3 } {
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < this.samples.length - 1; i++) {
      const s = this.samples[i];
      const dx = s.p.x - world.x;
      const dz = s.p.z - world.z;
      const d = dx * dx + dz * dz;
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }

    // Refine: project onto segment between best and best+1 (and best-1)
    const tryRefine = (i0: number, i1: number) => {
      const a = this.samples[i0];
      const b = this.samples[i1];
      const ax = a.p.x;
      const az = a.p.z;
      const bx = b.p.x;
      const bz = b.p.z;
      const dx = bx - ax;
      const dz = bz - az;
      const len2 = dx * dx + dz * dz || 1;
      const t = ((world.x - ax) * dx + (world.z - az) * dz) / len2;
      const tc = t < 0 ? 0 : t > 1 ? 1 : t;
      const px = ax + dx * tc;
      const pz = az + dz * tc;
      const ddx = world.x - px;
      const ddz = world.z - pz;
      const dist2 = ddx * ddx + ddz * ddz;
      return { dist2, tc, i0, i1 };
    };

    const next = (bestIdx + 1) % (this.samples.length - 1);
    const prev = (bestIdx - 1 + this.samples.length - 1) % (this.samples.length - 1);
    const a = tryRefine(bestIdx, next);
    const b = tryRefine(prev, bestIdx);
    const chosen = a.dist2 < b.dist2 ? a : b;

    const sa = this.samples[chosen.i0];
    const sb = this.samples[chosen.i1];
    const u0 = this.tArc[chosen.i0];
    const u1 = this.tArc[chosen.i1];
    // Wrap-aware lerp
    let du = u1 - u0;
    if (du > 0.5) du -= 1;
    if (du < -0.5) du += 1;
    const u = wrap01(u0 + du * chosen.tc);

    const forward = sa.t.clone().lerp(sb.t, chosen.tc).normalize();
    const right = new THREE.Vector3(forward.z, 0, -forward.x);
    const cx = sa.p.x + (sb.p.x - sa.p.x) * chosen.tc;
    const cz = sa.p.z + (sb.p.z - sa.p.z) * chosen.tc;
    const lateral = (world.x - cx) * right.x + (world.z - cz) * right.z;
    const arc = sa.arc + (sb.arc - sa.arc) * chosen.tc;

    return { u, arc, lateral, forward };
  }

  // ─────────────────────────────────────────────────────────────────
  //  geometry
  // ─────────────────────────────────────────────────────────────────
  private buildSurface(): void {
    const halfW = this.width * 0.5;
    const N = GAME_CONFIG.track.segments;

    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];

    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = this.curve.getPointAt(u);
      const t = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3(t.z, 0, -t.x);
      const lx = p.x - right.x * halfW;
      const lz = p.z - right.z * halfW;
      const rx = p.x + right.x * halfW;
      const rz = p.z + right.z * halfW;
      positions.push(lx, 0.02, lz);
      positions.push(rx, 0.02, rz);
      const v = (u * this.length) / 8;
      uvs.push(0, v, 1, v);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geom.setIndex(indices);
    geom.computeVertexNormals();

    const mat = new THREE.MeshStandardMaterial({
      color: GAME_CONFIG.track.surfaceColor,
      roughness: 0.95,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.receiveShadow = true;
    mesh.name = 'track-surface';
    this.object.add(mesh);

    // Shoulder (slightly wider, just below)
    const shoulderW = this.width + 6;
    const shPositions: number[] = [];
    const shIndices: number[] = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const p = this.curve.getPointAt(u);
      const t = this.curve.getTangentAt(u).normalize();
      const right = new THREE.Vector3(t.z, 0, -t.x);
      const lx = p.x - right.x * shoulderW * 0.5;
      const lz = p.z - right.z * shoulderW * 0.5;
      const rx = p.x + right.x * shoulderW * 0.5;
      const rz = p.z + right.z * shoulderW * 0.5;
      shPositions.push(lx, -0.02, lz);
      shPositions.push(rx, -0.02, rz);
    }
    for (let i = 0; i < N; i++) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      shIndices.push(a, c, b, b, c, d);
    }
    const shGeom = new THREE.BufferGeometry();
    shGeom.setAttribute('position', new THREE.Float32BufferAttribute(shPositions, 3));
    shGeom.setIndex(shIndices);
    shGeom.computeVertexNormals();
    const shMat = new THREE.MeshStandardMaterial({
      color: GAME_CONFIG.track.shoulderColor,
      roughness: 1.0,
    });
    const shoulder = new THREE.Mesh(shGeom, shMat);
    shoulder.receiveShadow = true;
    shoulder.name = 'track-shoulder';
    this.object.add(shoulder);
  }

  private buildKerbsAndLines(): void {
    // Dashed center line — small black/white quads via shader-free trick.
    const halfW = this.width * 0.5;
    const N = GAME_CONFIG.track.segments;
    const segLen = this.length / N;

    // Center dashed line: build a small ribbon then mask with alternating uvs via texture.
    const dashMaterial = new THREE.MeshBasicMaterial({
      color: 0xeae6df,
      transparent: true,
      opacity: 0.65,
    });

    // Use individual small planes: cheap enough at N segments.
    const dashGroup = new THREE.Group();
    dashGroup.name = 'center-dashes';
    for (let i = 0; i < N; i += 4) {
      const u = i / N;
      const p = this.curve.getPointAt(u);
      const t = this.curve.getTangentAt(u).normalize();
      const yaw = Math.atan2(t.x, t.z);
      const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.3, segLen * 2.2), dashMaterial);
      plane.rotation.x = -Math.PI / 2;
      plane.rotation.z = -yaw;
      plane.position.set(p.x, 0.025, p.z);
      dashGroup.add(plane);
    }
    this.object.add(dashGroup);

    // Kerbs on tight corners. We detect tight corners by curvature heuristic.
    const kerbColorA = GAME_CONFIG.track.kerbColors[0];
    const kerbColorB = GAME_CONFIG.track.kerbColors[1];

    const kerbMatA = new THREE.MeshStandardMaterial({ color: kerbColorA, roughness: 0.9 });
    const kerbMatB = new THREE.MeshStandardMaterial({ color: kerbColorB, roughness: 0.9 });

    // Sample curvature via finite differences.
    const kerbGroup = new THREE.Group();
    kerbGroup.name = 'kerbs';
    let toggle = false;
    let inCorner = false;
    for (let i = 0; i < N; i++) {
      const u0 = i / N;
      const uN = (i + 1) / N;
      const uP = ((i - 1 + N) % N) / N;
      const t0 = this.curve.getTangentAt(u0);
      const t1 = this.curve.getTangentAt(uN);
      const dot = t0.dot(t1);
      const curvature = 1 - dot; // 0 straight, ~2 sharp
      if (curvature > 0.003) {
        if (!inCorner) {
          toggle = !toggle;
          inCorner = true;
        }
        const p = this.curve.getPointAt(u0);
        const tNorm = this.curve.getTangentAt(u0).normalize();
        const right = new THREE.Vector3(tNorm.z, 0, -tNorm.x);
        const yaw = Math.atan2(tNorm.x, tNorm.z);

        // detect corner side: where the next tangent rotates
        const cross = t0.x * t1.z - t0.z * t1.x;
        const side = cross > 0 ? 1 : -1;
        const offset = side * (halfW + 0.55);

        const kerb = new THREE.Mesh(
          new THREE.BoxGeometry(1.1, 0.12, segLen * 1.05),
          i % 2 === 0 ? kerbMatA : kerbMatB,
        );
        // tiny alternating skip — keeps red/white feel
        if (Math.floor(i / 2) % 2 !== 0) kerb.material = kerb.material === kerbMatA ? kerbMatB : kerbMatA;
        void toggle;
        kerb.position.set(p.x + right.x * offset, 0.03, p.z + right.z * offset);
        kerb.rotation.y = -yaw;
        kerb.receiveShadow = true;
        kerbGroup.add(kerb);
      } else {
        inCorner = false;
      }
      void uP;
    }
    this.object.add(kerbGroup);
  }

  private buildStartFinishGate(): void {
    const halfW = this.width * 0.5;
    const u = 0;
    const p = this.curve.getPointAt(u);
    const t = this.curve.getTangentAt(u).normalize();
    const yaw = Math.atan2(t.x, t.z);
    const right = new THREE.Vector3(t.z, 0, -t.x);

    // Checker line on track surface
    const checkerGeom = new THREE.PlaneGeometry(this.width, 1.2, 12, 1);
    const checkerCanvas = document.createElement('canvas');
    checkerCanvas.width = 256;
    checkerCanvas.height = 32;
    const ctx = checkerCanvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#111';
      ctx.fillRect(0, 0, 256, 32);
      ctx.fillStyle = '#eae6df';
      const cw = 256 / 12;
      for (let i = 0; i < 12; i++) {
        if (i % 2 === 0) {
          ctx.fillRect(i * cw, 0, cw, 16);
          ctx.fillRect(i * cw + cw, 16, cw, 16);
        }
      }
    }
    const checkerTex = new THREE.CanvasTexture(checkerCanvas);
    checkerTex.colorSpace = THREE.SRGBColorSpace;
    checkerTex.anisotropy = 4;
    const checker = new THREE.Mesh(
      checkerGeom,
      new THREE.MeshBasicMaterial({ map: checkerTex, transparent: true }),
    );
    checker.rotation.x = -Math.PI / 2;
    checker.rotation.z = -yaw;
    checker.position.set(p.x, 0.03, p.z);
    this.object.add(checker);

    // Gantry: two posts + crossbar
    const postMat = new THREE.MeshStandardMaterial({ color: 0x1a1d22, roughness: 0.7, metalness: 0.4 });
    const postGeom = new THREE.BoxGeometry(0.35, 6.4, 0.35);
    const leftPost = new THREE.Mesh(postGeom, postMat);
    leftPost.castShadow = true;
    leftPost.position.set(p.x - right.x * (halfW + 0.6), 3.2, p.z - right.z * (halfW + 0.6));
    leftPost.rotation.y = -yaw;
    const rightPost = leftPost.clone();
    rightPost.position.set(p.x + right.x * (halfW + 0.6), 3.2, p.z + right.z * (halfW + 0.6));
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(this.width + 1.5, 0.5, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x222226, roughness: 0.6, metalness: 0.5 }),
    );
    beam.castShadow = true;
    beam.position.set(p.x, 6.2, p.z);
    beam.rotation.y = -yaw;

    // Emissive "START" panel
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(this.width * 0.5, 0.8),
      new THREE.MeshBasicMaterial({ color: 0xff5a3c }),
    );
    panel.position.set(p.x, 6.2, p.z + 0.001);
    panel.rotation.y = -yaw + Math.PI / 2;
    this.object.add(leftPost, rightPost, beam, panel);
  }
}
