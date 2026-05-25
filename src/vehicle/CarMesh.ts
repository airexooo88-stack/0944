import * as THREE from 'three';

/**
 * Procedural low-poly car: chassis, cabin, hood, wheels, headlights.
 * Designed to read clearly from chase camera angle.
 */
export interface CarMeshHandle {
  root: THREE.Group;
  body: THREE.Mesh;
  wheels: THREE.Object3D[];
  headlights: THREE.SpotLight[];
  /** Tail-light meshes — caller mutates their material emissiveIntensity. */
  tailLights: THREE.Mesh[];
}

export function buildCarMesh(bodyColor: number, withHeadlights = true): CarMeshHandle {
  const root = new THREE.Group();
  root.name = 'car';

  const bodyMat = new THREE.MeshStandardMaterial({
    color: bodyColor,
    roughness: 0.45,
    metalness: 0.35,
  });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c0d10, roughness: 0.7 });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x111418,
    roughness: 0.15,
    metalness: 0.6,
    emissive: 0x0a0c12,
    emissiveIntensity: 0.2,
  });

  // Main chassis (flat-ish slab)
  const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.55, 4.0), bodyMat);
  chassis.position.y = 0.55;
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  root.add(chassis);

  // Cabin
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.55, 1.6), bodyMat);
  cabin.position.set(0, 1.05, -0.25);
  cabin.castShadow = true;
  root.add(cabin);

  // Hood angle
  const hood = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.18, 1.0), bodyMat);
  hood.position.set(0, 0.92, 1.1);
  hood.castShadow = true;
  root.add(hood);

  // Windshields (front and rear glass)
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.55), glassMat);
  front.position.set(0, 1.05, 0.55);
  front.rotation.x = -Math.PI / 2 + 0.55;
  front.rotation.y = Math.PI;
  root.add(front);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.5), glassMat);
  back.position.set(0, 1.05, -1.05);
  back.rotation.x = Math.PI / 2 - 0.55;
  root.add(back);

  // Side windows
  const sideMat = glassMat.clone();
  for (const s of [-1, 1]) {
    const sideWin = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.45), sideMat);
    sideWin.position.set(s * 0.79, 1.1, -0.25);
    sideWin.rotation.y = (s * Math.PI) / 2;
    root.add(sideWin);
  }

  // Bumpers
  const bumperGeom = new THREE.BoxGeometry(1.75, 0.22, 0.25);
  const frontBumper = new THREE.Mesh(bumperGeom, darkMat);
  frontBumper.position.set(0, 0.42, 1.95);
  root.add(frontBumper);
  const rearBumper = new THREE.Mesh(bumperGeom, darkMat);
  rearBumper.position.set(0, 0.42, -1.95);
  root.add(rearBumper);

  // Headlights
  const headLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff5d0,
    emissive: 0xffe7a0,
    emissiveIntensity: 4.5,
  });
  // Tail-light material instances per-car (cloned) so brake-glow can be mutated.
  const tailLights: THREE.Mesh[] = [];
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.18, 0.08), headLightMat);
    hl.position.set(s * 0.55, 0.7, 2.02);
    root.add(hl);
    const tlMat = new THREE.MeshStandardMaterial({
      color: 0x3a0a0a,
      emissive: 0xff2a18,
      emissiveIntensity: 1.4,
    });
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.16, 0.08), tlMat);
    tl.position.set(s * 0.6, 0.72, -2.02);
    root.add(tl);
    tailLights.push(tl);
  }

  // Wheels
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x0a0a0c, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({
    color: 0x6f6f74,
    roughness: 0.4,
    metalness: 0.7,
  });
  const wheelGeom = new THREE.CylinderGeometry(0.42, 0.42, 0.32, 14);
  wheelGeom.rotateZ(Math.PI / 2);
  const rimGeom = new THREE.CylinderGeometry(0.18, 0.18, 0.34, 8);
  rimGeom.rotateZ(Math.PI / 2);

  const wheels: THREE.Object3D[] = [];
  const positions: [number, number, number, boolean][] = [
    [-0.86, 0.42, 1.35, true], // front-left  (steerable)
    [0.86, 0.42, 1.35, true],
    [-0.86, 0.42, -1.35, false],
    [0.86, 0.42, -1.35, false],
  ];
  for (const [x, y, z, isFront] of positions) {
    // Outer group handles steering (yaw). Inner group handles spin (pitch
    // around the wheel's axle). Nested so the two motions don't compose
    // into a tilted wheel.
    const steerGroup = new THREE.Group();
    steerGroup.position.set(x, y, z);
    steerGroup.userData.isFront = isFront;

    const spinGroup = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeom, wheelMat);
    tire.castShadow = true;
    const rim = new THREE.Mesh(rimGeom, rimMat);
    spinGroup.add(tire, rim);
    steerGroup.add(spinGroup);
    steerGroup.userData.spin = spinGroup;

    root.add(steerGroup);
    wheels.push(steerGroup);
  }

  // Real headlight cones (only on player car by default)
  const headlights: THREE.SpotLight[] = [];
  if (withHeadlights) {
    for (const s of [-1, 1]) {
      const spot = new THREE.SpotLight(
        0xfff0c8,
        16, // intensity
        55, // distance
        Math.PI / 5,
        0.55,
        1.4,
      );
      spot.position.set(s * 0.55, 0.65, 2.0);
      const target = new THREE.Object3D();
      target.position.set(s * 0.55, 0.0, 14);
      spot.target = target;
      spot.castShadow = false;
      root.add(spot);
      root.add(target);
      headlights.push(spot);
    }
  }

  return { root, body: chassis, wheels, headlights, tailLights };
}
