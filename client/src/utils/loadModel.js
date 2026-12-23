import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { PLYLoader } from 'three/examples/jsm/loaders/PLYLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// Only downloaded when a model uses Draco compression
const DRACO_DECODER_URL = 'https://www.gstatic.com/draco/versioned/decoders/1.5.6/';

// Problems with a message that is fine to show to the person viewing
class ModelError extends Error {}

const download = async ({ url, token, signal, onProgress }) => {
  const response = await fetch(url, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal
  });
  if (!response.ok) {
    throw new ModelError(response.status === 404
      ? 'The 3D file for this session is no longer available.'
      : `The server could not send the 3D file (error ${response.status}).`);
  }

  const total = Number(response.headers.get('Content-Length')) || 0;
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    if (total) onProgress?.(Math.min(100, Math.round((received / total) * 100)));
  }
  return new Blob(chunks).arrayBuffer();
};

const parseGltf = async (buffer) => {
  const isBinary = new TextDecoder().decode(buffer.slice(0, 4)) === 'glTF';
  if (!isBinary) {
    const { buffers = [], images = [] } = JSON.parse(new TextDecoder().decode(buffer));
    const missing = [...buffers, ...images].find(({ uri }) => uri && !uri.startsWith('data:'));
    if (missing) {
      throw new ModelError(`This .gltf file needs a separate file (${missing.uri}). Export the model as a single .glb file and upload that instead.`);
    }
  }

  const draco = new DRACOLoader().setDecoderPath(DRACO_DECODER_URL);
  try {
    const gltf = await new GLTFLoader()
      .setDRACOLoader(draco)
      .setMeshoptDecoder(MeshoptDecoder)
      .parseAsync(buffer, '');
    return gltf.scene;
  } finally {
    draco.dispose();
  }
};

const geometryToObject = (geometry, { isPointCloud = false } = {}) => {
  const vertexColors = geometry.hasAttribute('color');
  const color = vertexColors ? '#ffffff' : '#888888';

  if (isPointCloud) {
    geometry.computeBoundingSphere();
    const size = geometry.boundingSphere.radius * 0.02;
    return new THREE.Points(geometry, new THREE.PointsMaterial({ color, vertexColors, size }));
  }
  if (!geometry.hasAttribute('normal')) geometry.computeVertexNormals();
  return new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ color, vertexColors, side: THREE.DoubleSide })
  );
};

const parsers = {
  glb: parseGltf,
  gltf: parseGltf,
  obj: (buffer) => new OBJLoader().parse(new TextDecoder().decode(buffer)),
  stl: (buffer) => geometryToObject(new STLLoader().parse(buffer)),
  // A PLY file without faces is a scan made of points
  ply: (buffer) => {
    const geometry = new PLYLoader().parse(buffer);
    return geometryToObject(geometry, { isPointCloud: !geometry.index });
  }
};

/**
 * Download and open a model. Rejects with an Error whose message can be shown to the user.
 */
export const loadModel = async ({ url, fileType, token, signal, onProgress }) => {
  const parse = parsers[fileType];
  if (!parse) throw new ModelError(`The viewer can't open .${fileType} files.`);

  let object;
  try {
    const buffer = await download({ url, token, signal, onProgress });
    object = await parse(buffer);
  } catch (error) {
    if (signal?.aborted || error instanceof ModelError) throw error;
    console.error('Model loading failed:', error);
    throw new Error(error instanceof TypeError && /fetch|network/i.test(error.message)
      ? "Can't reach the server to download the 3D file."
      : "This 3D file couldn't be opened. It may be damaged or use an unsupported feature.");
  }

  if (new THREE.Box3().setFromObject(object).isEmpty()) {
    throw new ModelError('This 3D file opened but contains nothing to show.');
  }
  return object;
};

/**
 * Free the graphics memory of a model that is no longer shown
 */
export const disposeModel = (object) => {
  object.traverse((child) => {
    child.geometry?.dispose();
    [child.material, child.userData.originalMaterial, child.userData.overrideMaterial]
      .flat()
      .filter(Boolean)
      .forEach((material) => {
        Object.values(material).forEach((value) => { if (value?.isTexture) value.dispose(); });
        material.dispose();
      });
  });
};
