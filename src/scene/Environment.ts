import * as THREE from 'three';
import { Track } from './Track';

/**
 * Deterministic PRNG so the same world rebuilds identically.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Scatters atmospheric decor around the track:
 *   - low-poly pine/spruce trees (instanced for perf)
 *   - sodium-lamp posts on inner / outer edges of corners
 *   - distant terrain plane + low fog hills (impostors)
 *   - sparse road-side markers
 *
 * Trees are placed in a band offset from the track and rejected
 * if they overlap the asphalt.
 */
export class Environment {
  public readonly object = new THREE.Group();
  public readonly lampLights: THREE.PointLight[] = [];

  constructor(private track: Track, seed = 1337) {
    this.buildGround();
    this.buildTrees(seed);
    this.buildLampPosts();
    this.buildBackdrop();
  }

  private buildGround(): void {
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400, 1, 1),
      new THREE.MeshStandardMaterial({
        color: 0x0d0f12,
        roughness: 1,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    ground.name = 'ground';
    this.object.add(ground);

    // Subtle near-track grass band (slightly lighter, to read against asphalt).
    const grass = new THREE.Mesh(
      new THREE.PlaneGeometry(2400, 2400),
      new THREE.MeshStandardMaterial({
        color: 0x14171a,
        roughness: 1,
        transparent: true,
        opacity: 0.0,
      }),
    );
    grass.rotation.x = -Math.PI / 2;
    grass.position.y = -0.04;
    this.object.add(grass);
  }

  private buildTrees(seed: number): void {
    const rng = mulberry32(seed);

    // Tree primitive: cone + small trunk.
    const trunkGeom = new THREE.CylinderGeometry(0.18, 0.22, 1.4, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x2a1d12, roughness: 1 });
    const coneGeom = new THREE.ConeGeometry(1.6, 4.2, 7);
    const coneMat = new THREE.MeshStandardMaterial({ color: 0x131c14, roughness: 1 });

    // Use InstancedMesh for performance.
    const MAX = 420;
    const trunks = new THREE.InstancedMesh(trunkGeom, trunkMat, MAX);
    const cones = new THREE.InstancedMesh(coneGeom, coneMat, MAX);
    trunks.castShadow = false;
    cones.castShadow = true;

    const dummy = new THREE.Object3D();
    let placed = 0;
    let attempts = 0;
    const maxAttempts = MAX * 20;
    const ringRadiusMin = this.track.width * 0.5 + 4.5;
    const ringRadiusMax = 90;

    while (placed < MAX && attempts < maxAttempts) {
      attempts++;
      // Sample a random world point in a bounding region
      const x = (rng() * 2 - 1) * 240;
      const z = (rng() * 2 - 1) * 240 + 60;
      const proj = this.track.projectPoint(new THREE.Vector3(x, 0, z));
      const dist = Math.abs(proj.lateral);
      if (dist < ringRadiusMin) continue;
      if (dist > ringRadiusMax && rng() > 0.35) continue;

      const scale = 0.75 + rng() * 1.4;
      const yaw = rng() * Math.PI * 2;

      dummy.position.set(x, 0.7 * scale, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);

      dummy.position.y = (0.7 + 2.1) * scale;
      dummy.updateMatrix();
      cones.setMatrixAt(placed, dummy.matrix);

      placed += 1;
    }
    trunks.count = placed;
    cones.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    cones.instanceMatrix.needsUpdate = true;
    this.object.add(trunks, cones);
  }

  private buildLampPosts(): void {
    // Place lamps periodically along the track on alternating sides.
    const lampMat = new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.6, metalness: 0.4 });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x2a1a0c,
      roughness: 0.7,
      emissive: 0xff8a44,
      emissiveIntensity: 1.8,
    });

    const poleGeom = new THREE.CylinderGeometry(0.08, 0.1, 4.8, 6);
    const armGeom = new THREE.BoxGeometry(1.4, 0.08, 0.08);
    const headGeom = new THREE.BoxGeometry(0.6, 0.18, 0.35);

    const N = 24;
    for (let i = 0; i < N; i++) {
      const u = i / N;
      const sample = this.track.sampleAt(u);
      const right = sample.normal;
      const side = i % 2 === 0 ? 1 : -1;
      const offset = side * (this.track.width * 0.5 + 2.2);
      const px = sample.position.x + right.x * offset;
      const pz = sample.position.z + right.z * offset;

      const pole = new THREE.Mesh(poleGeom, lampMat);
      pole.position.set(px, 2.4, pz);
      pole.castShadow = false;

      const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
      const arm = new THREE.Mesh(armGeom, lampMat);
      arm.position.set(px - right.x * side * 0.7, 4.5, pz - right.z * side * 0.7);
      arm.rotation.y = -yaw;

      const head = new THREE.Mesh(headGeom, headMat);
      head.position.set(px - right.x * side * 1.3, 4.45, pz - right.z * side * 1.3);
      head.rotation.y = -yaw;

      const light = new THREE.PointLight(0xff9b5a, 1.6, 22, 1.8);
      light.position.set(head.position.x, head.position.y - 0.2, head.position.z);
      this.lampLights.push(light);

      this.object.add(pole, arm, head, light);
    }
  }

  private buildBackdrop(): void {
    // Distant low ridge — silhouettes against sky, sells depth.
    const ridgeGeom = new THREE.PlaneGeometry(1200, 80, 80, 1);
    const pos = ridgeGeom.attributes.position;
    for (let i = 0; i <= 80; i++) {
      const x = pos.getX(i);
      const noise =
        Math.sin(x * 0.04) * 6 +
        Math.sin(x * 0.11 + 1.7) * 3 +
        Math.sin(x * 0.27) * 1.5;
      pos.setY(i, 40 + noise);
      pos.setY(i + 81, -40);
    }
    pos.needsUpdate = true;
    ridgeGeom.computeVertexNormals();
    const ridgeMat = new THREE.MeshBasicMaterial({ color: 0x0b0e15, fog: true });
    const ridge = new THREE.Mesh(ridgeGeom, ridgeMat);
    ridge.position.set(0, 0, -350);
    this.object.add(ridge);

    const ridge2 = ridge.clone();
    ridge2.position.set(0, 0, 460);
    ridge2.rotation.y = Math.PI;
    this.object.add(ridge2);
  }
}
