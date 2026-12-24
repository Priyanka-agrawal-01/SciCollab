import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { STUDIO_MODELS, createStudioModel } from './studioModels.js';

const MARGIN = 1.1; // room around the model; the picture in StudioScene.jsx has the same

/**
 * Shows one studio model in an element: it turns slowly and can be dragged around.
 * Imports three.js, so load this file only when it is needed (see StudioScene.jsx).
 */
export function createStudioStage(element, { model, finish }) {
  const isStill = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  const canvas = renderer.domElement;
  canvas.setAttribute('role', 'img');
  canvas.className = 'absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing';
  element.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 120);
  const generator = new THREE.PMREMGenerator(renderer);
  const room = generator.fromScene(new RoomEnvironment(), 0.04);
  scene.environment = room.texture;

  const sun = new THREE.DirectionalLight('#ffffff', 2.3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 20;
  sun.shadow.bias = -0.0004;
  scene.add(sun, sun.target);

  const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.ShadowMaterial({ opacity: 0.24 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const turntable = new THREE.Group();
  scene.add(turntable);

  const controls = new OrbitControls(camera, canvas);
  controls.enableZoom = false;
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.minPolarAngle = 0.8;
  controls.maxPolarAngle = 1.62;
  canvas.style.touchAction = 'pan-y'; // a finger can still scroll the page

  let current = null;
  let info = null;
  let currentFinish = finish;
  let startedAt = performance.now();

  // Fit the model into the element, whatever its shape
  const frame = () => {
    const { clientWidth: width, clientHeight: height } = element;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const half = THREE.MathUtils.degToRad(camera.fov / 2);
    const distance = (MARGIN * info.reach) / Math.sin(Math.min(half, Math.atan(Math.tan(half) * camera.aspect)));
    camera.position.set(0, distance * 0.16, distance);
    camera.updateProjectionMatrix();
    controls.update();
  };

  const setModel = (name) => {
    if (current) {
      turntable.remove(current.object);
      current.dispose();
    }
    info = STUDIO_MODELS[name];
    current = createStudioModel(name);
    current.setFinish(currentFinish);
    turntable.add(current.object);
    canvas.setAttribute('aria-label', `${info.label} in 3D. Drag to turn it.`);
    startedAt = performance.now();
    floor.position.y = info.floor;
    floor.scale.setScalar(info.reach * 2.6);
    const size = info.reach * 1.9;
    sun.position.set(-info.reach, info.reach * 2.4, info.reach * 1.5);
    Object.assign(sun.shadow.camera, {
      left: -size, right: size, top: size, bottom: -size, near: 0.5, far: info.reach * 8
    });
    sun.shadow.camera.updateProjectionMatrix();
    frame();
  };

  const pose = (seconds) => {
    if (isStill) return;
    turntable.rotation.y = Math.sin(seconds * 0.3) * 0.55;
    if (info === STUDIO_MODELS.dna) current.body.rotation.y = seconds * 0.35;
    current.body.userData.turn?.(seconds * 0.9); // the gear set runs
  };

  let isVisible = true;
  let request = 0;
  const tick = (now) => {
    request = requestAnimationFrame(tick);
    if (!isVisible) return;
    pose((now - startedAt) / 1000);
    controls.update();
    renderer.render(scene, camera);
  };

  const resizeWatcher = new ResizeObserver(frame);
  const visibilityWatcher = new IntersectionObserver(([entry]) => { isVisible = entry.isIntersecting; });
  setModel(model);
  resizeWatcher.observe(element);
  visibilityWatcher.observe(element);
  request = requestAnimationFrame(tick);

  return {
    setModel,
    setFinish: (name) => {
      currentFinish = name;
      current.setFinish(name);
    },
    dispose: () => {
      cancelAnimationFrame(request);
      resizeWatcher.disconnect();
      visibilityWatcher.disconnect();
      controls.dispose();
      current.dispose();
      floor.geometry.dispose();
      floor.material.dispose();
      room.dispose();
      generator.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    }
  };
}
