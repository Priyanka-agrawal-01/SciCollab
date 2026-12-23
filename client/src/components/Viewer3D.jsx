import { useRef, useEffect, useState, useMemo, forwardRef, useImperativeHandle, useCallback } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, PerspectiveCamera, Html, TransformControls, Line } from '@react-three/drei';
import * as THREE from 'three';
import { Edit3, Trash2, Minus, ChevronUp, Ruler, X, Move, RotateCw, Maximize2, AlertCircle } from 'lucide-react';
import Shape3D from './Shape3D.jsx';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { MODEL_ID, REFLECTION_STRENGTH } from '../utils/scene';
import { loadModel, disposeModel } from '../utils/loadModel';
import { sendDrawStroke, sendDrawEnd, clearDrawings as clearDrawingsSocket, onSocketEvent, offSocketEvent } from '../utils/socket';

const DEFAULT_LAYERS = { models: true, shapes: true, annotations: true, drawings: true, grid: true };

// Matches the server's per-stroke limit
const MAX_STROKE_POINTS = 2000;

const TRANSFORM_LABELS = {
  translate: { label: 'Move', icon: Move },
  rotate: { label: 'Rotate', icon: RotateCw },
  scale: { label: 'Scale', icon: Maximize2 }
};

// Keep hover labels inside the viewer, below its panels and dialogs
const LABEL_Z_INDEX = [5, 0];

const SNAPSHOT_BACKGROUND = '#0b1020';

// Soft light from all sides. Metal only shows what it reflects, so without this it would be black,
// and metal is the default material of GLB files.
function StudioLight() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const generator = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const target = generator.fromScene(room, 0.04);
    scene.environment = target.texture;
    generator.dispose();
    room.traverse((object) => {
      object.geometry?.dispose();
      object.material?.dispose();
    });

    return () => {
      scene.environment = null;
      target.dispose();
    };
  }, [gl, scene]);

  return null;
}

// Parts of a model that can be seen and recolored: surfaces, and points of a scan
const isDrawable = (object) => object.isMesh || object.isPoints;

// Convert loader materials (e.g. OBJ's Phong) to MeshStandardMaterial so the material
// editor can change metalness/roughness, and remember the originals for "Reset"
const toStandardMaterial = (m) => {
  if (m.isMeshStandardMaterial || m.isPointsMaterial) return m;
  return new THREE.MeshStandardMaterial({
    color: m.color ? m.color.clone() : new THREE.Color('#ffffff'),
    map: m.map || null,
    vertexColors: m.vertexColors,
    side: m.side,
    transparent: m.transparent,
    opacity: m.opacity,
    metalness: 0,
    roughness: 1
  });
};

const prepareModel = (object) => {
  object.traverse((child) => {
    if (!isDrawable(child)) return;
    child.material = Array.isArray(child.material)
      ? child.material.map(toStandardMaterial)
      : toStandardMaterial(child.material);
    [child.material].flat().forEach((material) => { material.envMapIntensity = REFLECTION_STRENGTH; });
    child.userData.originalMaterial = child.material;
    child.castShadow = true;
    child.receiveShadow = true;
  });
};

// Apply material overrides ({ color, opacity, metalness, roughness }, any subset) on top of
// each mesh's original material; an empty object restores the originals
const applyMaterialOverrides = (object, overrides = {}) => {
  const hasOverrides = Object.keys(overrides).length > 0;

  object.traverse((child) => {
    const original = child.userData?.originalMaterial;
    if (!isDrawable(child) || !original) return;

    if (!hasOverrides) {
      child.material = original;
      return;
    }

    const originals = Array.isArray(original) ? original : [original];
    if (!child.userData.overrideMaterial) {
      child.userData.overrideMaterial = originals.map((m) => m.clone());
    }

    const overridden = child.userData.overrideMaterial.map((m, i) => {
      const base = originals[i];
      const wasTransparent = m.transparent;
      m.copy(base);
      if (overrides.color !== undefined) m.color.set(overrides.color);
      if (overrides.opacity !== undefined) {
        m.opacity = overrides.opacity;
        m.transparent = base.transparent || overrides.opacity < 1;
      }
      if (overrides.metalness !== undefined) m.metalness = overrides.metalness;
      if (overrides.roughness !== undefined) m.roughness = overrides.roughness;
      if (m.transparent !== wasTransparent) m.needsUpdate = true;
      return m;
    });

    child.material = Array.isArray(original) ? overridden : overridden[0];
  });
};

// Material values of the first mesh, shown in the editor before anything is changed
const readMaterialInfo = (object) => {
  let info = null;
  object.traverse((child) => {
    if (info || !isDrawable(child)) return;
    const m = Array.isArray(child.material) ? child.material[0] : child.material;
    info = {
      color: `#${m.color.getHexString()}`,
      opacity: m.opacity,
      metalness: m.metalness ?? 0,
      roughness: m.roughness ?? 1
    };
  });
  return info;
};

const getBounds = (object) => {
  const box = new THREE.Box3().setFromObject(object);
  if (box.isEmpty()) return null;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  return {
    min: box.min.toArray(),
    max: box.max.toArray(),
    center: center.toArray(),
    size: size.toArray(),
    maxDim: Math.max(size.x, size.y, size.z) || 1,
    radius: size.length() / 2 || 1
  };
};

// Model component; `createModel` builds the model in the browser (demo) instead of downloading `url`
function Model({ url, fileType, authToken, createModel, visible = true, transform, materialOverrides, onLoaded, onStatus, onPick }) {
  const [model, setModel] = useState(null);
  const raycaster = useThree((state) => state.raycaster);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;
  const onStatusRef = useRef(onStatus);
  onStatusRef.current = onStatus;

  useEffect(() => {
    const controller = new AbortController();
    let loaded = null;

    const load = async () => {
      onStatusRef.current?.({ state: 'loading', progress: 0 });
      try {
        const object = createModel
          ? createModel()
          : await loadModel({
              url,
              fileType,
              token: authToken,
              signal: controller.signal,
              onProgress: (progress) => onStatusRef.current?.({ state: 'loading', progress })
            });
        if (controller.signal.aborted) {
          disposeModel(object);
          return;
        }
        loaded = object;
        prepareModel(object);
        // Clicks count as hitting a scan when they are this close to one of its points
        raycaster.params.Points.threshold = (getBounds(object)?.maxDim ?? 1) * 0.005;
        setModel(object);
        onStatusRef.current?.({ state: 'ready' });
      } catch (error) {
        if (controller.signal.aborted) return;
        onStatusRef.current?.({ state: 'error', message: error.message });
      }
    };
    load();

    return () => {
      controller.abort();
      setModel(null);
      if (loaded) disposeModel(loaded);
    };
  }, [url, fileType, authToken, createModel, raycaster]);

  useEffect(() => {
    if (model) onLoadedRef.current?.(model);
  }, [model]);

  useEffect(() => {
    if (model) applyMaterialOverrides(model, materialOverrides);
  }, [model, materialOverrides]);

  if (!model) return null;

  return (
    <primitive
      object={model}
      name={MODEL_ID}
      visible={visible}
      position={transform?.position}
      rotation={transform?.rotation}
      scale={transform?.scale}
      onClick={onPick}
    />
  );
}

// Annotation marker component
function AnnotationMarker({ annotation, size = 0.05 }) {
  const [hovered, setHovered] = useState(false);
  const [pinned, setPinned] = useState(false); // tapping shows the text on touch screens
  const isOpen = hovered || pinned;

  return (
    <group position={[annotation.coords.x, annotation.coords.y, annotation.coords.z]}>
      <mesh
        onClick={(e) => {
          if (e.delta > 4) return;
          e.stopPropagation();
          setPinned(!pinned);
        }}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <sphereGeometry args={[size, 16, 16]} />
        <meshStandardMaterial
          color={annotation.color || '#ff0000'}
          emissive={annotation.color || '#ff0000'}
          emissiveIntensity={isOpen ? 0.5 : 0.2}
        />
      </mesh>
      {isOpen && annotation.text && (
        <Html zIndexRange={LABEL_Z_INDEX} style={{ pointerEvents: 'none' }}>
          <div className="ml-3 w-max max-w-[16rem] bg-black/80 text-white px-3 py-2 rounded-lg text-sm break-words">
            <p className="font-semibold">{annotation.userId?.name || 'Unknown'}</p>
            <p>{annotation.text}</p>
          </div>
        </Html>
      )}
    </group>
  );
}

// Camera controller component
function CameraController({ onCameraChange, externalCamera, disabled = false, apiRef }) {
  const { camera, gl, scene } = useThree();
  const controlsRef = useRef();
  const lastSentAt = useRef(0);
  const sendTimer = useRef(null);
  // True while the camera is moved by the app (someone else's view, fit, reset). Reporting those moves
  // would send them back and forth between people, and pull everyone's view along when someone joins.
  const isMovedByApp = useRef(false);

  const readCamera = useCallback(() => {
    const { target } = controlsRef.current;
    return {
      position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
      target: { x: target.x, y: target.y, z: target.z }
    };
  }, [camera]);

  const moveByApp = useCallback((move) => {
    clearTimeout(sendTimer.current);
    sendTimer.current = null;
    isMovedByApp.current = true;
    move(controlsRef.current);
    controlsRef.current.update();
    isMovedByApp.current = false;
  }, []);

  const applyCamera = useCallback(({ position, target }) => {
    if (!controlsRef.current) return;
    moveByApp((controls) => {
      camera.position.set(position.x, position.y, position.z);
      controls.target.set(target.x, target.y, target.z);
    });
  }, [camera, moveByApp]);

  useEffect(() => {
    if (externalCamera) applyCamera(externalCamera);
  }, [externalCamera, applyCamera]);

  useEffect(() => () => clearTimeout(sendTimer.current), []);

  useEffect(() => {
    if (!apiRef) return;
    apiRef.current = {
      // Frame these bounds, or show a saved view of them
      fit: (bounds, savedCamera) => {
        const controls = controlsRef.current;
        if (!controls) return;
        const center = bounds ? new THREE.Vector3(...bounds.center) : new THREE.Vector3();
        const radius = bounds ? bounds.radius : 1;
        // Fit the bounding sphere inside the narrower of the vertical/horizontal field of view
        const vFov = THREE.MathUtils.degToRad(camera.fov);
        const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect);
        const distance = (radius / Math.sin(Math.min(vFov, hFov) / 2)) * 1.15;
        const direction = new THREE.Vector3(0.5, 0.4, 1).normalize();

        camera.near = distance / 100;
        camera.far = distance * 100;
        camera.updateProjectionMatrix();
        controls.minDistance = radius * 0.1;
        controls.maxDistance = radius * 40;

        moveByApp(() => {
          camera.position.copy(center).addScaledVector(direction, distance);
          controls.target.copy(center);
        });
        if (savedCamera) applyCamera(savedCamera);
      },
      getCamera: () => (controlsRef.current ? readCamera() : null),
      // The browser clears the 3D canvas after showing it, so draw a fresh frame and copy it right away
      snapshot: () => {
        gl.render(scene, camera);
        const copy = document.createElement('canvas');
        copy.width = gl.domElement.width;
        copy.height = gl.domElement.height;
        const context = copy.getContext('2d');
        context.fillStyle = SNAPSHOT_BACKGROUND;
        context.fillRect(0, 0, copy.width, copy.height);
        context.drawImage(gl.domElement, 0, 0);
        return copy;
      }
    };
  }, [apiRef, camera, gl, scene, moveByApp, applyCamera, readCamera]);

  // Report the person's own moves at most 10 times per second, always including the final position
  const handleChange = () => {
    if (isMovedByApp.current || !onCameraChange || sendTimer.current) return;
    const wait = Math.max(0, 100 - (Date.now() - lastSentAt.current));
    sendTimer.current = setTimeout(() => {
      sendTimer.current = null;
      lastSentAt.current = Date.now();
      if (controlsRef.current) onCameraChange(readCamera());
    }, wait);
  };

  // makeDefault lets TransformControls pause orbiting while an object is dragged
  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      onChange={handleChange}
      enableDamping
      dampingFactor={0.05}
      enabled={!disabled}
      enablePan={true}
      panSpeed={1.0}
      screenSpacePanning={true}
    />
  );
}

// Outline box that follows the selected object
function SelectionBox({ object }) {
  const scene = useThree((state) => state.scene);
  const helper = useMemo(() => new THREE.BoxHelper(object, 0xa78bfa), [object]);

  useEffect(() => {
    scene.add(helper);
    return () => {
      scene.remove(helper);
      helper.geometry.dispose();
      helper.material.dispose();
    };
  }, [scene, helper]);

  useFrame(() => {
    helper.visible = object.visible;
    if (object.visible) helper.update();
  });

  return null;
}

// Selection outline + move/rotate/scale gizmo for the selected object
function SelectionTools({ selectedObject, transformMode, objectsKey, onTransformChange, onTransformEnd }) {
  const scene = useThree((state) => state.scene);
  const [target, setTarget] = useState(null);

  useEffect(() => {
    setTarget(selectedObject ? scene.getObjectByName(selectedObject) ?? null : null);
  }, [scene, selectedObject, objectsKey]);

  if (!target) return null;

  return (
    <>
      <SelectionBox object={target} />
      {transformMode && (
        <TransformControls
          object={target}
          mode={transformMode}
          onObjectChange={() => onTransformChange?.(selectedObject, target)}
          onMouseUp={() => onTransformEnd?.(selectedObject, target)}
        />
      )}
    </>
  );
}

// Group clicked points into distance pairs or angle triples and compute their values
const groupMeasurements = (mode, points) => {
  const groupSize = mode === 'angle' ? 3 : 2;
  const groups = [];

  for (let i = 0; i < points.length; i += groupSize) {
    const vectors = points.slice(i, i + groupSize).map((p) => new THREE.Vector3(...p));
    const group = { vectors, complete: vectors.length === groupSize, label: null, labelPosition: null };

    if (group.complete && mode === 'distance') {
      const distance = vectors[0].distanceTo(vectors[1]);
      group.label = `${distance.toFixed(distance < 10 ? 3 : 2)} units`;
      group.labelPosition = vectors[0].clone().lerp(vectors[1], 0.5);
    } else if (group.complete && mode === 'angle') {
      // Angle at the middle point, between the first and last points
      const a = vectors[0].clone().sub(vectors[1]);
      const b = vectors[2].clone().sub(vectors[1]);
      group.label = `${THREE.MathUtils.radToDeg(a.angleTo(b)).toFixed(1)}°`;
      group.labelPosition = vectors[1];
    }

    groups.push(group);
  }

  return groups;
};

function Measurements({ groups, markerSize }) {
  return groups.map((group, gi) => (
    <group key={gi}>
      {group.vectors.map((v, i) => (
        <mesh key={i} position={v} renderOrder={999}>
          <sphereGeometry args={[markerSize, 16, 16]} />
          <meshBasicMaterial color="#facc15" depthTest={false} transparent />
        </mesh>
      ))}
      {group.vectors.length > 1 && (
        <Line points={group.vectors} color="#facc15" lineWidth={2} depthTest={false} renderOrder={998} />
      )}
      {group.label && (
        <Html position={group.labelPosition} center zIndexRange={LABEL_Z_INDEX} style={{ pointerEvents: 'none' }}>
          <div className="px-2 py-1 rounded-md bg-black/80 text-yellow-300 text-xs font-mono whitespace-nowrap border border-yellow-400/40">
            {group.label}
          </div>
        </Html>
      )}
    </group>
  ));
}

// Group that follows the model's transform every frame, for content stored in the model's
// local space (annotations, drawings) so it moves with the model, even mid-drag
function ModelSpace({ modelRef, children }) {
  const groupRef = useRef();

  useFrame(() => {
    const model = modelRef.current;
    const group = groupRef.current;
    if (!model || !group) return;
    group.position.copy(model.position);
    group.quaternion.copy(model.quaternion);
    group.scale.copy(model.scale);
  });

  return <group ref={groupRef}>{children}</group>;
}

// Turns pointer positions into 3D points for freehand drawing
function DrawingPicker({ apiRef, offset }) {
  const get = useThree((state) => state.get);

  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    raycaster.params.Points.threshold = offset; // for scans made of points
    const ndc = new THREE.Vector2();

    apiRef.current = {
      // World point under the pointer: on the model or a shape if one is hit (nudged toward the
      // camera so the line isn't hidden in the surface), otherwise on a plane facing the camera
      // through `planePoint` (the previous stroke point) or the orbit target
      pick: (clientX, clientY, planePoint) => {
        const { camera, gl, scene, controls } = get();
        const rect = gl.domElement.getBoundingClientRect();
        ndc.set(
          ((clientX - rect.left) / rect.width) * 2 - 1,
          -((clientY - rect.top) / rect.height) * 2 + 1
        );
        raycaster.setFromCamera(ndc, camera);

        const targets = scene.children.filter(o => o.visible && (o.name === MODEL_ID || o.name.startsWith('shape-')));
        const hit = raycaster.intersectObjects(targets, true)[0];
        if (hit) return hit.point.clone().addScaledVector(raycaster.ray.direction, -offset);

        const normal = camera.getWorldDirection(new THREE.Vector3());
        const through = planePoint || controls?.target || new THREE.Vector3();
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(normal, through);
        return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
      }
    };
  }, [apiRef, get, offset]);

  return null;
}

function Strokes({ strokes }) {
  return strokes
    .filter((stroke) => stroke.points.length > 1)
    .map((stroke) => (
      <Line key={stroke.id} points={stroke.points} color={stroke.color} lineWidth={3} />
    ));
}

// Main Viewer3D component
const Viewer3D = forwardRef(({
  url,
  fileType,
  authToken,
  createModel,
  initialCamera = null,
  onCameraChange,
  externalCamera,
  sessionId,
  offline = false,
  canDraw = true,
  shapes = [],
  selectedObject = null,
  onSelectObject,
  onObjectTransform,
  onObjectTransforming,
  canEditScene = true,
  editLockReason = '',
  isOwner = false,
  modelTransform,
  modelMaterial,
  savedDrawings = [],
  lighting,
  transformMode,
  measurementMode,
  onMeasurementModeChange,
  annotationMode = false,
  onAnnotationPoint,
  onModelLoaded,
  layers = DEFAULT_LAYERS,
  annotations = []
}, ref) => {
  const cameraApiRef = useRef(null);
  const drawPickerRef = useRef(null);
  const modelRef = useRef(null);
  const strokeRef = useRef(null); // stroke being drawn: { id, color, points, lastWorld, sentCount, timer }
  const strokeFrameRef = useRef(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [drawColor, setDrawColor] = useState('#ff0000');
  const [showDrawControls, setShowDrawControls] = useState(true);
  const [strokes, setStrokes] = useState(savedDrawings); // finished strokes, points in model space
  const [remoteStrokes, setRemoteStrokes] = useState({}); // other people's in-progress strokes by id
  const [myStroke, setMyStroke] = useState(null);
  const [bounds, setBounds] = useState(null);
  const [modelKey, setModelKey] = useState(null);
  const [status, setStatus] = useState({ state: 'loading', progress: 0 }); // of the model download
  const [measurePoints, setMeasurePoints] = useState([]);

  useImperativeHandle(ref, () => ({
    // Frame the model where it is now (it may have been moved since loading)
    resetCamera: () => {
      const current = modelRef.current ? getBounds(modelRef.current) : null;
      cameraApiRef.current?.fit(current ?? bounds);
    },
    getCamera: () => cameraApiRef.current?.getCamera() ?? null,
    snapshot: () => cameraApiRef.current?.snapshot() ?? null
  }), [bounds]);

  // Stop drawing if it becomes unavailable, e.g. when the connection drops
  useEffect(() => {
    if (!canDraw) setIsDrawing(false);
  }, [canDraw]);

  // Start fresh whenever the measurement tool changes or is turned off
  useEffect(() => {
    setMeasurePoints([]);
  }, [measurementMode]);

  const initialCameraRef = useRef(initialCamera);

  const handleModelLoaded = useCallback((object) => {
    modelRef.current = object;
    const modelBounds = getBounds(object);
    setBounds(modelBounds);
    setModelKey(object.uuid);
    cameraApiRef.current?.fit(modelBounds, initialCameraRef.current);
    onModelLoaded?.({ bounds: modelBounds, material: readMaterialInfo(object) });
  }, [onModelLoaded]);

  // Clicks on the model or a shape: place an annotation, add a measurement point, or select it
  const pickObject = (objectId, e) => {
    // Ignore orbit drags and objects hidden by the layer toggles
    if (e.delta > 4 || !e.eventObject.visible) return;
    e.stopPropagation();
    if (isDrawing) return;

    if (annotationMode) {
      // Stored in the model's local space so the marker moves with the model
      const point = modelRef.current ? modelRef.current.worldToLocal(e.point.clone()) : e.point;
      onAnnotationPoint?.({ x: point.x, y: point.y, z: point.z });
      return;
    }
    if (measurementMode) {
      setMeasurePoints((prev) => [...prev, e.point.toArray()]);
      return;
    }
    onSelectObject?.(objectId);
  };
  // The 3D scene updates slightly later than the page, so its click handlers always call the newest
  // version. Otherwise a quick click after "Annotate" would still select the object.
  const pickObjectRef = useRef(pickObject);
  pickObjectRef.current = pickObject;
  const handlePick = (objectId) => (e) => pickObjectRef.current(objectId, e);

  const handlePointerMissed = () => {
    if (!annotationMode && !measurementMode) onSelectObject?.(null);
  };

  const readTransform = (object) => ({
    position: object.position.toArray(),
    rotation: [object.rotation.x, object.rotation.y, object.rotation.z],
    scale: object.scale.toArray()
  });

  // Model and shape transforms are shared with the session
  const handleTransformChange = (objectId, object) => {
    onObjectTransforming?.(objectId, readTransform(object));
  };

  const handleTransformEnd = (objectId, object) => {
    onObjectTransform?.(objectId, readTransform(object));
  };

  // Saved strokes arrive with the session (and again on re-join)
  useEffect(() => {
    setStrokes(savedDrawings);
    setRemoteStrokes({});
  }, [savedDrawings]);

  // Drawing: pointer positions become 3D points in the model's local space
  const toModelSpace = (worldPoint) => (
    (modelRef.current ? modelRef.current.worldToLocal(worldPoint.clone()) : worldPoint).toArray()
  );

  // Re-render the stroke being drawn at most once per animation frame
  const scheduleStrokeRender = () => {
    if (strokeFrameRef.current) return;
    strokeFrameRef.current = requestAnimationFrame(() => {
      strokeFrameRef.current = null;
      const stroke = strokeRef.current;
      if (stroke) setMyStroke({ id: stroke.id, color: stroke.color, points: [...stroke.points] });
    });
  };

  // Send newly added points to others at most every 50ms
  const scheduleStrokeSend = (stroke) => {
    if (stroke.timer) return;
    stroke.timer = setTimeout(() => {
      stroke.timer = null;
      const fresh = stroke.points.slice(stroke.sentCount);
      if (!fresh.length) return;
      sendDrawStroke(sessionId, stroke.id, fresh, stroke.color);
      stroke.sentCount = stroke.points.length;
    }, 50);
  };

  const handleDrawStart = (e) => {
    if (e.button !== 0) return;
    const point = drawPickerRef.current?.pick(e.clientX, e.clientY);
    if (!point) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    strokeRef.current = {
      id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      color: drawColor,
      points: [toModelSpace(point)],
      lastWorld: point,
      sentCount: 0,
      timer: null
    };
    scheduleStrokeRender();
  };

  const handleDrawMove = (e) => {
    const stroke = strokeRef.current;
    if (!stroke || stroke.points.length >= MAX_STROKE_POINTS) return;

    const point = drawPickerRef.current?.pick(e.clientX, e.clientY, stroke.lastWorld);
    if (!point || point.distanceTo(stroke.lastWorld) < sceneSize * 0.002) return;

    stroke.points.push(toModelSpace(point));
    stroke.lastWorld = point;
    scheduleStrokeRender();
    scheduleStrokeSend(stroke);
  };

  const handleDrawEnd = () => {
    const stroke = strokeRef.current;
    if (!stroke) return;
    strokeRef.current = null;
    clearTimeout(stroke.timer);
    setMyStroke(null);
    if (stroke.points.length < 2) return;

    // The full stroke is saved; others replace their live copy with it
    setStrokes((prev) => [...prev, { id: stroke.id, color: stroke.color, points: stroke.points }]);
    sendDrawEnd(sessionId, stroke.id, stroke.points, stroke.color);
  };

  useEffect(() => () => {
    cancelAnimationFrame(strokeFrameRef.current);
    clearTimeout(strokeRef.current?.timer);
  }, []);

  // Receive drawings from other users
  useEffect(() => {
    if (!sessionId || offline) return;

    // New points of someone's in-progress stroke
    const handleUpdateStroke = ({ strokeId, points, color }) => {
      setRemoteStrokes((prev) => ({
        ...prev,
        [strokeId]: { id: strokeId, color, points: [...(prev[strokeId]?.points || []), ...points] }
      }));
    };

    // Someone finished a stroke
    const handleDrawingSaved = ({ drawing }) => {
      setRemoteStrokes((prev) => {
        const { [drawing.id]: _finished, ...rest } = prev;
        return rest;
      });
      setStrokes((prev) => (prev.some((s) => s.id === drawing.id) ? prev : [...prev, drawing]));
    };

    // Listen for clear drawings event
    const handleDrawingsCleared = () => {
      setStrokes([]);
      setRemoteStrokes({});
    };

    onSocketEvent('updateStroke', handleUpdateStroke);
    onSocketEvent('drawingSaved', handleDrawingSaved);
    onSocketEvent('drawingsCleared', handleDrawingsCleared);

    return () => {
      offSocketEvent('updateStroke', handleUpdateStroke);
      offSocketEvent('drawingSaved', handleDrawingSaved);
      offSocketEvent('drawingsCleared', handleDrawingsCleared);
    };
  }, [sessionId, offline]);

  // Owner only; the server confirms by sending drawingsCleared to everyone
  const handleClearDrawings = () => {
    if (!confirm('Delete all drawings for everyone in this session?')) return;
    if (offline) setStrokes([]);
    else clearDrawingsSocket(sessionId);
  };

  const visibleLayers = { ...DEFAULT_LAYERS, ...layers };
  const sceneSize = bounds ? bounds.maxDim : 2;
  const markerSize = sceneSize * 0.012;
  const gridSize = sceneSize * 3;
  const gridPosition = bounds ? [bounds.center[0], bounds.min[1], bounds.center[2]] : [0, -1, 0];
  const objectsKey = `${modelKey}|${visibleLayers.shapes ? shapes.map((s) => s.id).join(',') : ''}`;

  const measurementGroups = measurementMode ? groupMeasurements(measurementMode, measurePoints) : [];
  const measurementResults = measurementGroups.filter((g) => g.complete);
  const pointsPerMeasurement = measurementMode === 'angle' ? 3 : 2;
  const pointsRemaining = pointsPerMeasurement - (measurePoints.length % pointsPerMeasurement);
  const measurementHint = pointsRemaining === pointsPerMeasurement
    ? (measurementMode === 'angle'
        ? 'Click three points on the model: start, corner, end.'
        : 'Click two points on the model or a shape.')
    : `Click ${pointsRemaining} more point${pointsRemaining > 1 ? 's' : ''}.`;

  const selectedLabel = selectedObject === MODEL_ID
    ? 'Model'
    : shapes.find((s) => s.id === selectedObject)?.name;
  // Viewers can't move the shared model or shapes
  const transformLocked = !!transformMode && !!selectedLabel && !canEditScene;
  const liveStrokes = [...Object.values(remoteStrokes), ...(myStroke ? [myStroke] : [])];
  const TransformIcon = transformMode ? TRANSFORM_LABELS[transformMode].icon : null;

  return (
    <div className="relative w-full h-full">
      {/* Three.js Canvas */}
      <div className="w-full h-full">
        <Canvas shadows onPointerMissed={handlePointerMissed}>
          <PerspectiveCamera makeDefault position={[0, 0, 5]} />
          <StudioLight />

          <CameraController
            onCameraChange={onCameraChange}
            externalCamera={externalCamera}
            disabled={isDrawing}
            apiRef={cameraApiRef}
          />

          {/* Lighting (?? so a slider at 0 really turns the light off) */}
          <ambientLight intensity={lighting?.ambient ?? 0.5} />
          <directionalLight
            position={[10, 10, 5]}
            intensity={lighting?.directional ?? 1}
            castShadow
          />
          <pointLight
            position={[0, 10, 0]}
            intensity={lighting?.point ?? 0.5}
          />

          {visibleLayers.grid && (
            <gridHelper args={[gridSize, 20, '#6366f1', '#374151']} position={gridPosition} />
          )}

          {/* Model */}
          <Model
            url={url}
            fileType={fileType}
            authToken={authToken}
            createModel={createModel}
            visible={visibleLayers.models}
            transform={modelTransform}
            materialOverrides={modelMaterial}
            onLoaded={handleModelLoaded}
            onStatus={setStatus}
            onPick={handlePick(MODEL_ID)}
          />

          {/* Shapes */}
          {visibleLayers.shapes && shapes.map((shape) => (
            <Shape3D
              key={shape.id}
              shape={shape}
              onClick={handlePick(shape.id)}
            />
          ))}

          {/* Annotations and drawings are stored in model space and move with the model */}
          <ModelSpace modelRef={modelRef}>
            {visibleLayers.annotations && annotations.map((annotation) => (
              <AnnotationMarker
                key={annotation._id}
                annotation={annotation}
                size={markerSize * 1.5}
              />
            ))}
            {visibleLayers.drawings && (
              <>
                <Strokes strokes={strokes} />
                <Strokes strokes={liveStrokes} />
              </>
            )}
          </ModelSpace>

          <DrawingPicker apiRef={drawPickerRef} offset={sceneSize * 0.004} />

          <Measurements groups={measurementGroups} markerSize={markerSize} />

          <SelectionTools
            selectedObject={selectedObject}
            transformMode={transformLocked ? null : transformMode}
            objectsKey={objectsKey}
            onTransformChange={handleTransformChange}
            onTransformEnd={handleTransformEnd}
          />
        </Canvas>
      </div>

      {status.state === 'loading' && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none" role="status">
          <div className="text-center text-white">
            <div className="w-14 h-14 border-4 border-white border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
            <p>{status.progress > 0 ? `Loading model... ${status.progress}%` : 'Loading model...'}</p>
          </div>
        </div>
      )}

      {status.state === 'error' && (
        <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none" role="alert">
          <div className="max-w-sm text-center p-6 bg-dark-surface-primary/95 rounded-xl border border-dark-border-default shadow-2xl">
            <AlertCircle className="w-10 h-10 text-red-400 mx-auto mb-3" />
            <p className="font-semibold text-dark-text-primary mb-1">The model didn&apos;t load</p>
            <p className="text-sm text-dark-text-secondary">{status.message}</p>
          </div>
        </div>
      )}

      {/* Captures the pointer while drawing; strokes themselves are 3D lines in the scene */}
      {isDrawing && (
        <div
          className="absolute inset-0 z-10 cursor-crosshair touch-none"
          onPointerDown={handleDrawStart}
          onPointerMove={handleDrawMove}
          onPointerUp={handleDrawEnd}
          onPointerCancel={handleDrawEnd}
        />
      )}

      {/* Transform status */}
      {transformMode && (
        <div className="absolute top-4 right-4 z-20 max-w-xs bg-dark-surface-primary/95 backdrop-blur-xl rounded-xl border border-dark-border-default shadow-2xl px-3 py-2 flex items-center gap-2">
          <TransformIcon className="w-4 h-4 text-cosmic-400 shrink-0" />
          <p className="text-xs text-dark-text-secondary">
            {transformLocked ? (
              editLockReason
            ) : selectedLabel ? (
              <>
                <span className="font-semibold text-dark-text-primary">{TRANSFORM_LABELS[transformMode].label}</span>
                {' '}{selectedLabel}: drag the gizmo. Esc to exit.
              </>
            ) : (
              'Click the model or a shape to transform it.'
            )}
          </p>
        </div>
      )}

      {/* Measurement panel */}
      {measurementMode && (
        <div className="absolute top-4 right-4 z-20 w-64 bg-dark-surface-primary/95 backdrop-blur-xl rounded-xl border border-dark-border-default shadow-2xl overflow-hidden">
          <div className="bg-dark-surface-secondary/80 pl-3 pr-1.5 py-1.5 border-b border-dark-border-subtle flex items-center justify-between">
            <h3 className="text-xs font-semibold text-dark-text-primary tracking-wide uppercase flex items-center gap-2">
              <Ruler className="w-3.5 h-3.5" />
              {measurementMode === 'angle' ? 'Measure Angle' : 'Measure Distance'}
            </h3>
            <button
              onClick={() => onMeasurementModeChange?.(null)}
              className="p-1 rounded-md text-dark-text-tertiary hover:text-white hover:bg-dark-surface-tertiary transition-colors"
              title="Exit measurement"
              aria-label="Exit measurement"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="p-3 space-y-3">
            <p className="text-xs text-dark-text-tertiary">{measurementHint}</p>
            {measurementResults.length > 0 && (
              <ul className="space-y-1 max-h-40 overflow-y-auto">
                {measurementResults.map((result, i) => (
                  <li key={i} className="flex items-center justify-between text-sm">
                    <span className="text-dark-text-muted">#{i + 1}</span>
                    <span className="font-mono text-yellow-300">{result.label}</span>
                  </li>
                ))}
              </ul>
            )}
            {measurePoints.length > 0 && (
              <button
                onClick={() => setMeasurePoints([])}
                className="w-full px-3 py-2 text-xs font-medium bg-dark-surface-tertiary text-dark-text-secondary rounded-lg hover:bg-dark-surface-tertiary/80 hover:text-white transition-all duration-200"
              >
                Clear measurements
              </button>
            )}
          </div>
        </div>
      )}

      {/* Drawing Controls */}
      <div className="absolute bottom-4 left-1/2 transform -translate-x-1/2 z-20">
        {showDrawControls ? (
          <div className="bg-dark-surface-primary/95 backdrop-blur-xl rounded-xl border border-dark-border-default shadow-2xl overflow-hidden">
            <div className="bg-dark-surface-secondary/80 pl-3 pr-1.5 py-1.5 border-b border-dark-border-subtle flex items-center justify-between gap-4">
              <h3 className="text-xs font-semibold text-dark-text-primary tracking-wide uppercase">Drawing Tools</h3>
              <button
                onClick={() => setShowDrawControls(false)}
                className="p-1 rounded-md text-dark-text-tertiary hover:text-white hover:bg-dark-surface-tertiary transition-colors"
                title="Minimize"
                aria-label="Minimize drawing tools"
              >
                <Minus className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2">
              <button
                onClick={() => setIsDrawing(!isDrawing)}
                disabled={!canDraw}
                className={`w-full px-4 py-2.5 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-all duration-200 flex items-center justify-center space-x-2 font-medium ${
                  isDrawing
                    ? 'bg-cosmic-600 text-white shadow-lg shadow-cosmic-600/30 ring-2 ring-cosmic-500/50'
                    : 'bg-dark-surface-tertiary text-dark-text-secondary hover:bg-dark-surface-tertiary/80 hover:text-white'
                }`}
                title="Toggle Draw Mode"
              >
                <Edit3 className="w-4 h-4" />
                <span className="text-sm">{isDrawing ? 'Drawing...' : 'Draw'}</span>
              </button>

              {isDrawing && (
                <>
                  <div className="pt-2 border-t border-dark-border-subtle">
                    <label className="text-xs font-medium text-dark-text-tertiary block mb-2">Pen Color</label>
                    <div className="flex items-center space-x-2">
                      <input
                        type="color"
                        value={drawColor}
                        onChange={(e) => setDrawColor(e.target.value)}
                        className="w-10 h-10 rounded-lg cursor-pointer border-2 border-dark-border-default"
                        title="Pick color"
                      />
                      <span className="text-xs font-mono text-dark-text-secondary">{drawColor}</span>
                    </div>
                  </div>

                  {isOwner && (
                    <button
                      onClick={handleClearDrawings}
                      className="w-full px-4 py-2.5 bg-red-600/10 text-red-400 rounded-lg hover:bg-red-600 hover:text-white transition-all duration-200 flex items-center justify-center space-x-2 font-medium"
                      title="Clear all drawings for everyone"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="text-sm">Clear All</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </div>
        ) : (
          <button
            onClick={() => setShowDrawControls(true)}
            className="px-3 py-2 bg-dark-surface-primary/95 backdrop-blur-xl rounded-xl border border-dark-border-default shadow-2xl flex items-center gap-2 text-dark-text-secondary hover:text-white transition-colors"
            title="Show drawing tools"
            aria-label="Show drawing tools"
          >
            <Edit3 className="w-4 h-4" />
            <span className="text-xs font-semibold uppercase tracking-wide">Drawing Tools</span>
            {isDrawing && (
              <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: drawColor }} title="Drawing is on" />
            )}
            <ChevronUp className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
});

Viewer3D.displayName = 'Viewer3D';

export default Viewer3D;
