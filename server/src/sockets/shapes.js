import Session from '../models/Session.js';

const SHAPE_TYPES = ['box', 'sphere', 'cylinder', 'cone', 'torus', 'plane'];
const ID_PATTERN = /^shape-[A-Za-z0-9-]{1,40}$/;
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MAX_SHAPES = 200;
const MAX_PARAMS = 8;
// Edit permission is cached briefly because transforms stream several updates per second
const PERMISSION_TTL_MS = 15000;

const isFiniteNumber = (n) => typeof n === 'number' && Number.isFinite(n);
const clamp01 = (n) => Math.min(1, Math.max(0, n));

const toVec3 = (value) => (
  Array.isArray(value) && value.length >= 3 && value.slice(0, 3).every(isFiniteNumber)
    ? value.slice(0, 3)
    : undefined
);

const sanitizeMaterial = (material) => {
  if (!material || typeof material !== 'object') return {};
  const clean = {};
  if (COLOR_PATTERN.test(material.color)) clean.color = material.color;
  for (const key of ['opacity', 'metalness', 'roughness']) {
    if (isFiniteNumber(material[key])) clean[key] = clamp01(material[key]);
  }
  return clean;
};

const sanitizeName = (name) => (
  typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : undefined
);

// Fields that may change after a shape is created
const sanitizeChanges = (changes) => {
  if (!changes || typeof changes !== 'object') return {};
  const clean = {};
  for (const key of ['position', 'rotation', 'scale']) {
    const vector = toVec3(changes[key]);
    if (vector) clean[key] = vector;
  }
  const material = sanitizeMaterial(changes.material);
  if (Object.keys(material).length) clean.material = material;
  const name = sanitizeName(changes.name);
  if (name) clean.name = name;
  return clean;
};

const sanitizeShape = (shape, userId) => {
  if (!shape || !ID_PATTERN.test(shape.id) || !SHAPE_TYPES.includes(shape.type)) return null;

  const params = {};
  for (const [key, value] of Object.entries(shape.params || {}).slice(0, MAX_PARAMS)) {
    if (isFiniteNumber(value)) params[key] = value;
  }

  return {
    id: shape.id,
    type: shape.type,
    name: sanitizeName(shape.name) || shape.type,
    params,
    color: COLOR_PATTERN.test(shape.color) ? shape.color : '#3b82f6',
    material: sanitizeMaterial(shape.material),
    position: toVec3(shape.position) || [0, 0, 0],
    rotation: toVec3(shape.rotation) || [0, 0, 0],
    scale: toVec3(shape.scale) || [1, 1, 1],
    createdBy: userId,
    createdAt: new Date()
  };
};

// Model transform/material changes; an empty material object resets the model to its original look
const sanitizeModelChanges = (changes) => {
  if (!changes || typeof changes !== 'object') return {};
  const clean = {};
  for (const key of ['position', 'rotation', 'scale']) {
    const vector = toVec3(changes[key]);
    if (vector) clean[key] = vector;
  }
  if (changes.material && typeof changes.material === 'object') {
    clean.material = sanitizeMaterial(changes.material);
  }
  return clean;
};

/**
 * Owners and editors may change shapes and the model; viewers only receive updates
 */
const canEditScene = async (socket, sessionId) => {
  if (!sessionId || socket.currentSessionId !== sessionId) return false;

  const cached = socket.shapePermission;
  if (cached && cached.sessionId === sessionId && Date.now() - cached.checkedAt < PERMISSION_TTL_MS) {
    return cached.allowed;
  }

  const session = await Session.findById(sessionId).select('owner participants').lean();
  const allowed = !!session && (
    String(session.owner) === socket.userId ||
    session.participants.some(p => (
      String(p.userId) === socket.userId && (p.role === 'owner' || p.role === 'editor')
    ))
  );

  socket.shapePermission = { sessionId, allowed, checkedAt: Date.now() };
  return allowed;
};

/**
 * Tell the sender why a change was refused and send the saved scene so it can roll back
 */
const rejectAndResync = async (socket, sessionId, message) => {
  socket.emit('error', { message });
  try {
    if (!sessionId || socket.currentSessionId !== sessionId) return;
    const session = await Session.findById(sessionId).select('shapes modelState').lean();
    if (session) {
      socket.emit('shapesSync', { shapes: session.shapes || [] });
      socket.emit('modelSync', { modelState: session.modelState || {} });
    }
  } catch (error) {
    console.error('Scene resync error:', error);
  }
};

export const initializeShapeHandlers = (io) => {
  io.on('connection', (socket) => {
    /**
     * Add a shape to the session
     */
    socket.on('shapeAdd', async (data = {}) => {
      const { sessionId, shape } = data;
      try {
        if (!(await canEditScene(socket, sessionId))) {
          await rejectAndResync(socket, sessionId, 'Only the owner and editors can add shapes');
          return;
        }

        const clean = sanitizeShape(shape, socket.userId);
        if (!clean) {
          await rejectAndResync(socket, sessionId, 'Invalid shape');
          return;
        }

        // Atomic push that skips duplicate ids and caps the number of shapes
        const result = await Session.updateOne(
          {
            _id: sessionId,
            'shapes.id': { $ne: clean.id },
            [`shapes.${MAX_SHAPES - 1}`]: { $exists: false }
          },
          { $push: { shapes: clean } }
        );

        if (!result.modifiedCount) {
          await rejectAndResync(socket, sessionId, 'Could not add shape');
          return;
        }

        socket.to(sessionId).emit('shapeAdded', { shape: clean, userId: socket.userId });
      } catch (error) {
        console.error('Shape add error:', error);
        socket.emit('error', { message: 'Failed to add shape' });
      }
    });

    /**
     * Update a shape's transform, material or name
     */
    socket.on('shapeUpdate', async (data = {}) => {
      const { sessionId, shapeId, changes } = data;
      try {
        if (!(await canEditScene(socket, sessionId))) {
          await rejectAndResync(socket, sessionId, 'Only the owner and editors can edit shapes');
          return;
        }

        const clean = sanitizeChanges(changes);
        if (!ID_PATTERN.test(shapeId) || !Object.keys(clean).length) return;

        const $set = {};
        for (const [key, value] of Object.entries(clean)) {
          if (key === 'material') {
            for (const [materialKey, materialValue] of Object.entries(value)) {
              $set[`shapes.$.material.${materialKey}`] = materialValue;
            }
          } else {
            $set[`shapes.$.${key}`] = value;
          }
        }

        const result = await Session.updateOne({ _id: sessionId, 'shapes.id': shapeId }, { $set });
        if (!result.matchedCount) {
          await rejectAndResync(socket, sessionId, 'Shape not found');
          return;
        }

        socket.to(sessionId).emit('shapeUpdated', { shapeId, changes: clean, userId: socket.userId });
      } catch (error) {
        console.error('Shape update error:', error);
        socket.emit('error', { message: 'Failed to update shape' });
      }
    });

    /**
     * Remove a shape from the session
     */
    socket.on('shapeDelete', async (data = {}) => {
      const { sessionId, shapeId } = data;
      try {
        if (!(await canEditScene(socket, sessionId))) {
          await rejectAndResync(socket, sessionId, 'Only the owner and editors can delete shapes');
          return;
        }

        if (!ID_PATTERN.test(shapeId)) return;

        const result = await Session.updateOne({ _id: sessionId }, { $pull: { shapes: { id: shapeId } } });
        if (result.modifiedCount) {
          socket.to(sessionId).emit('shapeDeleted', { shapeId, userId: socket.userId });
        }
      } catch (error) {
        console.error('Shape delete error:', error);
        socket.emit('error', { message: 'Failed to delete shape' });
      }
    });

    /**
     * Update the uploaded model's shared transform or material overrides
     */
    socket.on('modelUpdate', async (data = {}) => {
      const { sessionId, changes } = data;
      try {
        if (!(await canEditScene(socket, sessionId))) {
          await rejectAndResync(socket, sessionId, 'Only the owner and editors can change the model');
          return;
        }

        const clean = sanitizeModelChanges(changes);
        if (!Object.keys(clean).length) return;

        const $set = {};
        for (const [key, value] of Object.entries(clean)) {
          $set[`modelState.${key}`] = value;
        }

        const result = await Session.updateOne({ _id: sessionId }, { $set });
        if (!result.matchedCount) return;

        socket.to(sessionId).emit('modelUpdated', { changes: clean, userId: socket.userId });
      } catch (error) {
        console.error('Model update error:', error);
        socket.emit('error', { message: 'Failed to update model' });
      }
    });
  });
};

export default initializeShapeHandlers;
