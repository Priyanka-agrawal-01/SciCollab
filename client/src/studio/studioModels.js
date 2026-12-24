import * as THREE from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Finishes for the main part of a model.
export const FINISHES = {
  orange: '#ff4a12',
  green: '#08794a',
  blue: '#1f6feb',
  black: '#202327',
};

const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const UP = vec(0, 1, 0);

const plastic = (color) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.18, envMapIntensity: 0.6 });

const createParts = () => ({
  main: plastic(FINISHES.orange),
  dark: plastic('#26292e'),
  light: plastic('#fbfcfd'),
  soft: plastic('#c3c9d1'),
  blue: plastic('#2f6fe4'),
  red: plastic('#c8102e'),
});

const addMesh = (group, geometry, material, place) => {
  const mesh = new THREE.Mesh(geometry, material);
  place?.(mesh);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  return mesh;
};

const addRod = (group, from, to, radius, material) => {
  const direction = to.clone().sub(from);
  addMesh(group, new THREE.CapsuleGeometry(radius, direction.length(), 8, 20), material, (mesh) => {
    mesh.position.copy(from).lerp(to, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
  });
};

// --- DNA: one turn is 3.4 units long, as a real turn is 3.4 nm -------------------------------
const TURNS = 1.7;
const PITCH = 3.4;
const strandPoint = (turn, second) => {
  const angle = turn * Math.PI * 2 + (second ? 2.35 : 0);
  return vec(Math.cos(angle), (turn - TURNS / 2) * PITCH, Math.sin(angle));
};

function buildDna(parts) {
  const group = new THREE.Group();
  for (const second of [false, true]) {
    const points = Array.from({ length: 70 }, (_, i) => strandPoint((i / 69) * TURNS, second));
    const material = second ? parts.dark : parts.main;
    addMesh(group, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 260, 0.2, 24), material);
    for (const end of [points[0], points[69]]) {
      addMesh(group, new THREE.SphereGeometry(0.2, 24, 16), material, (mesh) => mesh.position.copy(end));
    }
  }
  const pairs = Math.round(TURNS * 10);
  for (let i = 0; i < pairs; i++) {
    const turn = 0.05 + (i / (pairs - 1)) * (TURNS - 0.1);
    const a = strandPoint(turn, false);
    const b = strandPoint(turn, true);
    const flip = (i * 7 + (i >> 2)) % 2 === 0;
    const middle = a.clone().lerp(b, flip ? 0.44 : 0.56);
    const gap = b.clone().sub(a).normalize().multiplyScalar(0.115);
    addRod(group, a, middle.clone().sub(gap), 0.105, flip ? parts.light : parts.soft);
    addRod(group, middle.clone().add(gap), b, 0.105, flip ? parts.soft : parts.light);
  }
  return group;
}

// --- Caffeine, from its real atom positions --------------------------------------------------
const CAFFEINE = `O .47 2.5688 0|O -3.1271 -.4436 0|N -.9686 -1.3125 0|N 2.2182 .1412 0|N -1.3477 1.0797 0|N 1.4119 -1.9372 0|C .8579 .2592 0|C .3897 -1.0264 0|C .0307 1.422 0|C -1.9061 -.2495 0|C 2.5032 -1.1998 0|C -1.4276 -2.696 0|C 3.1926 1.2061 0|C -2.2969 2.1881 0|H 3.5163 -1.5787 0|H -1.0451 -3.1973 -.8937|H -2.5186 -2.7596 0|H -1.0447 -3.1963 .8957|H 4.1992 .7801 0|H 3.0468 1.8092 -.8992|H 3.0466 1.8083 .9004|H -1.8087 3.1651 0|H -2.9322 2.1027 .8881|H -2.9346 2.1021 -.8849`
  .split('|')
  .map((line) => {
    const [element, x, y, z] = line.split(' ');
    return { element, at: vec(Number(x), Number(y), Number(z)) };
  });

function buildMolecule(parts) {
  const group = new THREE.Group();
  const look = { C: [parts.main, 0.5], N: [parts.blue, 0.5], O: [parts.dark, 0.5], H: [parts.light, 0.33] };
  const ball = new THREE.SphereGeometry(1, 48, 32);
  CAFFEINE.forEach(({ element, at }, i) => {
    const [material, radius] = look[element];
    addMesh(group, ball, material, (mesh) => {
      mesh.position.copy(at);
      mesh.scale.setScalar(radius);
    });
    for (const other of CAFFEINE.slice(i + 1)) {
      const limit = element === 'H' || other.element === 'H' ? 1.25 : 1.6;
      if (at.distanceTo(other.at) < limit) addRod(group, at, other.at, 0.14, parts.soft);
    }
  });
  return group;
}

// --- A planetary gear set that really meshes: 18 + 2 x 12 = 42 teeth --------------------------
const MODULE = 0.1;
const gearOutline = (teeth, inner, grow = 0) => {
  const pitch = (teeth * MODULE) / 2;
  const tip = pitch + (inner ? -MODULE * 0.9 : MODULE * 0.9);
  const root = pitch + (inner ? MODULE * 1.1 : -MODULE * 1.1);
  const step = (Math.PI * 2) / teeth;
  const points = [];
  for (let i = 0; i < teeth; i++) {
    for (const [offset, radius] of [[-0.32, root], [-0.235, pitch], [-0.12, tip], [0.12, tip], [0.235, pitch], [0.32, root]]) {
      const width = offset + (Math.sign(offset) * grow) / 10;
      points.push(new THREE.Vector2(Math.cos((i + width) * step) * radius, Math.sin((i + width) * step) * radius));
    }
  }
  return points;
};
const circlePoints = (radius, x = 0, y = 0, steps = 48) => Array.from({ length: steps }, (_, i) => {
  const angle = (i / steps) * Math.PI * 2;
  return new THREE.Vector2(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
});
const circle = (...args) => new THREE.Path(circlePoints(...args).reverse());
// bevelOffset keeps the rounded edges inside the outline, so the teeth never touch
const BEVEL = 0.018;
const solid = (shape, depth) => {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth, bevelSize: BEVEL, bevelOffset: -BEVEL, bevelThickness: 0.03, bevelSegments: 3
  });
  geometry.translate(0, 0, -depth / 2);

  // Smooth the curved sides but keep the front and back flat
  const smooth = toCreasedNormals(geometry, 0.45);
  const { position, normal } = smooth.attributes;
  const [a, b, c] = [vec(0, 0, 0), vec(0, 0, 0), vec(0, 0, 0)];
  for (let i = 0; i < position.count; i += 3) {
    [a, b, c].forEach((corner, k) => corner.fromBufferAttribute(position, i + k));
    const z = b.sub(a).cross(c.sub(a)).normalize().z;
    if (Math.abs(z) > 0.95) [0, 1, 2].forEach((k) => normal.setXYZ(i + k, 0, 0, Math.sign(z)));
  }
  return smooth;
};

function buildGears(parts) {
  const group = new THREE.Group();
  const [sunTeeth, planetTeeth, ringTeeth] = [18, 12, 42];
  const orbit = ((sunTeeth + planetTeeth) * MODULE) / 2;

  const ringShape = new THREE.Shape(circlePoints(2.62, 0, 0, 180));
  ringShape.holes.push(new THREE.Path(gearOutline(ringTeeth, true).reverse()));
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2 + Math.PI / 6;
    ringShape.holes.push(circle(0.085, Math.cos(angle) * 2.42, Math.sin(angle) * 2.42));
  }
  addMesh(group, solid(ringShape, 0.56), parts.main);

  const sunShape = new THREE.Shape(gearOutline(sunTeeth, false, -0.12));
  sunShape.holes.push(circle(0.36));
  const sun = addMesh(group, solid(sunShape, 0.6), parts.dark);

  const carrier = new THREE.Group();
  group.add(carrier);
  const plate = new THREE.Shape(circlePoints(1, 0, 0, 90).map((point) => (
    point.multiplyScalar(1.12 + 0.62 * Math.cos(point.angle() * 3))
  )));
  plate.holes.push(circle(0.3));
  addMesh(carrier, solid(plate, 0.1), parts.soft, (mesh) => { mesh.position.z = -0.44; });

  const planetShape = new THREE.Shape(gearOutline(planetTeeth, false, -0.12));
  planetShape.holes.push(circle(0.2));
  const planetGeometry = solid(planetShape, 0.5);
  const planets = [0, 1, 2].map((i) => {
    const angle = (i / 3) * Math.PI * 2;
    const place = (mesh) => mesh.position.set(Math.cos(angle) * orbit, Math.sin(angle) * orbit, 0);
    addMesh(carrier, new THREE.CylinderGeometry(0.17, 0.17, 0.86, 32), parts.dark, (mesh) => { place(mesh); mesh.rotation.x = Math.PI / 2; });
    return { angle, mesh: addMesh(carrier, planetGeometry, parts.light, place) };
  });

  // turning the sun by "a" turns the carrier by a * 18 / 60 when the ring is held still
  group.userData.turn = (a) => {
    const carried = (a * sunTeeth) / (sunTeeth + ringTeeth);
    sun.rotation.z = a;
    carrier.rotation.z = carried;
    for (const { angle, mesh } of planets) {
      const world = angle + carried;
      // a planet gap faces a sun tooth along the line between their centres
      const spin = Math.PI + world + Math.PI / planetTeeth + ((world - a) * sunTeeth) / planetTeeth;
      mesh.rotation.z = spin - carried;
    }
  };
  group.userData.turn(0);
  return group;
}

export const STUDIO_MODELS = {
  dna: { label: 'DNA', build: buildDna, tilt: [0.12, 0, -0.42], reach: 3.3, floor: -3.4 },
  molecule: { label: 'Molecule', build: buildMolecule, tilt: [-0.62, 0.25, 0.1], reach: 3.85, floor: -3.75 },
  gears: { label: 'Gear set', build: buildGears, tilt: [-0.3, -0.5, 0], reach: 3.0, floor: -2.85 },
};

export function createStudioModel(name) {
  const parts = createParts();
  const { build, tilt } = STUDIO_MODELS[name];
  const body = build(parts);
  const box = new THREE.Box3().setFromObject(body);
  body.position.sub(box.getCenter(vec(0, 0, 0)));
  const hold = new THREE.Group();
  hold.rotation.set(...tilt);
  hold.add(body);
  return {
    object: hold,
    body,
    setFinish: (finish) => parts.main.color.set(FINISHES[finish]),
    dispose: () => {
      body.traverse((node) => node.geometry?.dispose());
      Object.values(parts).forEach((material) => material.dispose());
    },
  };
}
