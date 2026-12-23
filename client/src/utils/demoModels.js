import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Give a geometry one flat color so differently colored parts can be merged into a single mesh
const paint = (geometry, color) => {
  const { r, g, b } = new THREE.Color(color);
  const count = geometry.getAttribute('position').count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
};

const atom = (position, radius, color) => (
  paint(new THREE.SphereGeometry(radius, 20, 14).translate(position.x, position.y, position.z), color)
);

const rod = (from, to, radius, color) => {
  const direction = to.clone().sub(from);
  const geometry = new THREE.CylinderGeometry(radius, radius, direction.length(), 12);
  geometry.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.clone().normalize())
  );
  const middle = from.clone().lerp(to, 0.5);
  return paint(geometry.translate(middle.x, middle.y, middle.z), color);
};

const toMesh = (geometry, options = {}) => new THREE.Mesh(
  geometry,
  new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.1, roughness: 0.4, ...options })
);

const createC60 = () => {
  // Corners of a truncated icosahedron with edge length 2, halved so a bond is 1 unit long
  const phi = (1 + Math.sqrt(5)) / 2;
  const corners = [[0, 1, 3 * phi], [1, 2 + phi, 2 * phi], [phi, 2, 2 * phi + 1]];
  const atoms = new Map();
  for (const [a, b, c] of corners) {
    for (const [x, y, z] of [[a, b, c], [b, c, a], [c, a, b]]) {
      for (let signs = 0; signs < 8; signs++) {
        const point = new THREE.Vector3(
          signs & 1 ? -x : x, signs & 2 ? -y : y, signs & 4 ? -z : z
        ).multiplyScalar(0.5);
        atoms.set(point.toArray().map((n) => (n + 0).toFixed(3).replace('-0.000', '0.000')).join(), point);
      }
    }
  }

  const points = [...atoms.values()];
  const parts = points.map((point) => atom(point, 0.24, '#64748b'));
  points.forEach((from, i) => {
    points.slice(i + 1).forEach((to) => {
      if (Math.abs(from.distanceTo(to) - 1) < 0.01) parts.push(rod(from, to, 0.08, '#cbd5e1'));
    });
  });
  return toMesh(mergeGeometries(parts));
};

const createDna = () => {
  const pairs = 30;
  const rise = 0.34;
  const baseColors = [['#ef4444', '#3b82f6'], ['#10b981', '#f59e0b'], ['#3b82f6', '#ef4444'], ['#f59e0b', '#10b981']];
  const parts = [];
  let previous = null;

  for (let i = 0; i < pairs; i++) {
    const angle = (i - pairs / 2) * ((2 * Math.PI) / 10);
    const y = (i - pairs / 2) * rise;
    const strandAt = (offset) => new THREE.Vector3(Math.cos(angle + offset), y, Math.sin(angle + offset));
    const a = strandAt(0);
    const b = strandAt(Math.PI);
    const middle = a.clone().lerp(b, 0.5);
    const [colorA, colorB] = baseColors[(i * 7) % 4];

    parts.push(atom(a, 0.16, '#a78bfa'), atom(b, 0.16, '#22d3ee'));
    parts.push(rod(a, middle, 0.06, colorA), rod(middle, b, 0.06, colorB));
    if (previous) {
      parts.push(rod(previous.a, a, 0.08, '#a78bfa'), rod(previous.b, b, 0.08, '#22d3ee'));
    }
    previous = { a, b };
  }
  return toMesh(mergeGeometries(parts));
};

const createWaves = () => {
  const geometry = new THREE.PlaneGeometry(8, 8, 160, 160).rotateX(-Math.PI / 2);
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const low = new THREE.Color('#1e3a8a');
  const middle = new THREE.Color('#14b8a6');
  const high = new THREE.Color('#fde047');
  const color = new THREE.Color();
  const wave = (distance) => (0.35 * Math.cos(distance * 5)) / (1 + distance * 0.25);

  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const height = wave(Math.hypot(x - 1.257, z)) + wave(Math.hypot(x + 1.257, z));
    position.setY(i, height);
    const level = THREE.MathUtils.clamp(height / 1.2 + 0.5, 0, 1);
    if (level < 0.5) color.copy(low).lerp(middle, level * 2);
    else color.copy(middle).lerp(high, level * 2 - 1);
    colors.set([color.r, color.g, color.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return toMesh(geometry, { side: THREE.DoubleSide });
};

// Model for each demo session id
export const DEMO_MODELS = {
  'demo-c60': createC60,
  'demo-dna': createDna,
  'demo-waves': createWaves
};
