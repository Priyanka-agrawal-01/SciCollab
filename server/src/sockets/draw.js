import Session from '../models/Session.js';

const STROKE_ID_PATTERN = /^stroke-[A-Za-z0-9-]{1,40}$/;
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MAX_POINTS_PER_STROKE = 2000;
const MAX_POINTS_PER_UPDATE = 200;
const MAX_DRAWINGS = 1000;

const isFiniteNumber = (n) => typeof n === 'number' && Number.isFinite(n);

// Keep only valid [x, y, z] points (model-local 3D coordinates)
const cleanPoints = (points, max) => (
  Array.isArray(points)
    ? points
        .slice(0, max)
        .filter(p => Array.isArray(p) && p.length >= 3 && p.slice(0, 3).every(isFiniteNumber))
        .map(p => p.slice(0, 3))
    : []
);

const isInSession = (socket, sessionId) => !!sessionId && socket.currentSessionId === sessionId;

export const initializeDrawHandlers = (io) => {
  io.on("connection", (socket) => {
    // Handle drawing strokes: relay new points of an in-progress stroke to others
    socket.on("drawStroke", (data = {}) => {
      const { sessionId, strokeId, points, color } = data;
      if (!isInSession(socket, sessionId) || !STROKE_ID_PATTERN.test(strokeId) || !COLOR_PATTERN.test(color)) return;

      const clean = cleanPoints(points, MAX_POINTS_PER_UPDATE);
      if (!clean.length) return;

      socket.to(sessionId).emit("updateStroke", {
        strokeId,
        points: clean,
        color,
        userId: socket.userId
      });
    });

    // Handle drawing end - save to database
    socket.on("drawEnd", async (data = {}) => {
      const { sessionId, strokeId, path, color } = data;
      try {
        if (!isInSession(socket, sessionId) || !STROKE_ID_PATTERN.test(strokeId) || !COLOR_PATTERN.test(color)) return;

        const points = cleanPoints(path, MAX_POINTS_PER_STROKE);
        if (points.length < 2) return;

        const drawing = {
          id: strokeId,
          color,
          path: points.map(([x, y, z]) => ({ x, y, z })),
          userId: socket.userId,
          timestamp: new Date()
        };

        // Save to database (capped so a session can't grow without bound)
        const result = await Session.updateOne(
          { _id: sessionId, [`drawings.${MAX_DRAWINGS - 1}`]: { $exists: false } },
          { $push: { drawings: drawing } }
        );

        if (!result.modifiedCount) {
          socket.emit("error", { message: "Drawing limit reached for this session" });
          return;
        }

        // Others replace their live copy of the stroke with the saved one
        socket.to(sessionId).emit("drawingSaved", {
          drawing: { id: strokeId, color, points, userId: socket.userId }
        });
      } catch (error) {
        console.error('Error saving drawing:', error);
        socket.emit("error", { message: "Failed to save drawing" });
      }
    });

    // Handle clear all drawings (owner only)
    socket.on("clearDrawings", async (data = {}) => {
      const { sessionId } = data;
      try {
        if (!isInSession(socket, sessionId)) return;

        // Check if user is owner
        const session = await Session.findById(sessionId).select('owner').lean();
        if (!session) {
          socket.emit("error", { message: "Session not found" });
          return;
        }

        if (String(session.owner) !== socket.userId) {
          socket.emit("error", { message: "Only owner can clear drawings" });
          return;
        }

        // Clear drawings from database
        await Session.updateOne(
          { _id: sessionId },
          { $set: { drawings: [] } }
        );

        // Notify all users
        io.to(sessionId).emit("drawingsCleared");
      } catch (error) {
        console.error('Error clearing drawings:', error);
        socket.emit("error", { message: "Failed to clear drawings" });
      }
    });
  });
};
