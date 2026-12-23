// Selection id (and object name) for the uploaded model; shapes use their own `shape-…` ids
export const MODEL_ID = 'scene-model';

// Material a new shape starts with (its color comes from the Add Shape picker)
export const DEFAULT_SHAPE_MATERIAL = {
  opacity: 1,
  metalness: 0.3,
  roughness: 0.5
};

// Model files the viewer can open; the server accepts the same list
export const MODEL_FILE_TYPES = ['.glb', '.gltf', '.obj', '.ply', '.stl'];

export const MAX_UPLOAD_MB = Number(import.meta.env.VITE_MAX_UPLOAD_MB); // set in vite.config.js

// How strongly models and shapes reflect the studio light in the viewer
export const REFLECTION_STRENGTH = 0.4;
