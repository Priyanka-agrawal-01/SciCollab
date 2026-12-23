import jwt from 'jsonwebtoken';
import Session from '../models/Session.js';
import Annotation from '../models/Annotation.js';
import User from '../models/User.js';
import socketManager from '../managers/socketManager.js';
import crypto from 'crypto';
import mongoose from 'mongoose';

const MAX_CHAT_LENGTH = 2000;
const MAX_ANNOTATION_LENGTH = 1000;

// Ids come from the browser: accept only real id strings, never objects that could act as query operators
const isId = (value) => typeof value === 'string' && mongoose.isValidObjectId(value);

// What other people in the session may see about someone
const publicUser = (user) => ({ _id: user._id, name: user.name });

// { x, y, z } with real numbers, or null; a malformed point would crash the other viewers
const cleanPoint = (point) => (
  point && ['x', 'y', 'z'].every(axis => Number.isFinite(point[axis]))
    ? { x: point.x, y: point.y, z: point.z }
    : null
);

const cleanCamera = (camera) => {
  const position = cleanPoint(camera?.position);
  const target = cleanPoint(camera?.target);
  return position && target ? { position, target } : null;
};

/**
 * Verify socket JWT token
 */
const verifySocketToken = async (token) => {
  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId).select('-passwordHash');
    return user;
  } catch (error) {
    return null;
  }
};

/**
 * Initialize Socket.IO handlers
 */
export const initializeSocketHandlers = (io) => {
  
  // Middleware to authenticate socket connections
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth.token;
      
      if (!token) {
        return next(new Error('Authentication error'));
      }

      const user = await verifySocketToken(token);
      
      if (!user) {
        return next(new Error('Authentication error'));
      }

      socket.userId = user._id.toString();
      socket.user = user;
      next();
    } catch (error) {
      next(new Error('Authentication error'));
    }
  });

  io.on('connection', (socket) => {
    // Leave the live session; others are only told when the person's last tab is gone
    const leaveCurrentSession = () => {
      const sessionId = socket.currentSessionId;
      if (!sessionId) return;
      socket.currentSessionId = null;
      socket.leave(sessionId);

      if (socketManager.leaveSession(sessionId, socket.userId, socket.id)) {
        io.to(sessionId).emit('userLeft', {
          userId: socket.userId,
          user: publicUser(socket.user),
          timestamp: Date.now()
        });
      }
    };

    /**
     * Join session room
     */
    socket.on('joinSession', async (data) => {
      try {
        const sessionId = data?.sessionId;

        if (!isId(sessionId)) {
          socket.emit('error', { message: 'Session not found' });
          return;
        }

        socket.requestedSessionId = sessionId;

        // Opening a session link adds the person as a viewer
        await Session.addParticipant(sessionId, socket.userId);

        const session = await Session.findById(sessionId)
          .populate('owner', 'name email')
          .populate('participants.userId', 'name email');

        if (!session) {
          socket.emit('error', { message: 'Session not found' });
          return;
        }

        // The person may have left or closed the tab while the session was loading
        if (!socket.connected || socket.requestedSessionId !== sessionId) return;

        if (socket.currentSessionId !== sessionId) leaveCurrentSession();

        // Join socket room
        socket.join(sessionId);
        socket.currentSessionId = sessionId;
        // Re-check shape edit rights on (re)join, e.g. after an invite upgraded this user's role
        socket.shapePermission = null;

        const { sessionUsers, isNewJoin } = socketManager.joinSession(sessionId, socket.userId, socket.id);

        // Get annotations
        const annotations = await Annotation.find({ sessionId })
          .sort({ createdAt: 1 })
          .populate('userId', 'name email');

        // Send session data to user
        socket.emit('sessionJoined', {
          session,
          annotations,
          activeUsers: sessionUsers
        });

        // Notify others only about the person's first tab
        if (isNewJoin) {
          socket.to(sessionId).emit('userJoined', {
            userId: socket.userId,
            user: publicUser(socket.user),
            role: session.getUserRole(socket.userId),
            timestamp: new Date()
          });
        }
      } catch (error) {
        console.error('Join session error:', error);
        socket.emit('error', { message: 'Failed to join session' });
      }
    });

    /**
     * Camera movement sync
     */
    socket.on('cameraMove', (data) => {
      try {
        const { sessionId } = data;
        const camera = cleanCamera(data.camera);

        if (!camera || !sessionId || socket.currentSessionId !== sessionId) {
          return;
        }

        // Broadcast to others in the room
        socket.to(sessionId).emit('cameraMove', {
          userId: socket.userId,
          camera,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('Camera move error:', error);
      }
    });

    /**
     * Add annotation
     */
    socket.on('annotationAdd', async (data) => {
      try {
        const { sessionId, text, color, type } = data;
        const coords = cleanPoint(data.coords);

        if (!sessionId || socket.currentSessionId !== sessionId) {
          socket.emit('error', { message: 'Invalid session' });
          return;
        }

        // Verify session and permissions
        const session = await Session.findById(sessionId);
        
        if (!session || !session.isParticipant(socket.userId)) {
          socket.emit('error', { message: 'Not authorized' });
          return;
        }

        if (!session.settings.allowAnnotations) {
          socket.emit('error', { message: 'Annotations disabled' });
          return;
        }

        if (!coords || (text && (typeof text !== 'string' || text.length > MAX_ANNOTATION_LENGTH))) {
          socket.emit('error', { message: `Annotations can be at most ${MAX_ANNOTATION_LENGTH} characters` });
          return;
        }

        // Create annotation
        const annotation = new Annotation({
          sessionId,
          userId: socket.userId,
          coords,
          text: text || '',
          color: color || '#ff0000',
          type: type || 'point'
        });

        await annotation.save();
        await annotation.populate('userId', 'name email');

        await Session.updateOne({ _id: sessionId }, { $addToSet: { annotations: annotation._id } });

        // Broadcast to all in room (including sender)
        io.to(sessionId).emit('annotationCreated', {
          annotation,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('Annotation add error:', error);
        socket.emit('error', { message: 'Failed to create annotation' });
      }
    });

    /**
     * Update annotation
     */
    socket.on('annotationUpdate', async (data) => {
      try {
        const { annotationId, text, color } = data;

        const annotation = isId(annotationId) && await Annotation.findById(annotationId);
        
        if (!annotation) {
          socket.emit('error', { message: 'Annotation not found' });
          return;
        }

        // Check ownership
        if (annotation.userId.toString() !== socket.userId) {
          socket.emit('error', { message: 'Not authorized' });
          return;
        }

        // Update
        if (text !== undefined) annotation.text = text;
        if (color !== undefined) annotation.color = color;
        annotation.updatedAt = new Date();
        
        await annotation.save();
        await annotation.populate('userId', 'name email');

        // Broadcast update
        io.to(annotation.sessionId.toString()).emit('annotationUpdated', {
          annotation,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('Annotation update error:', error);
        socket.emit('error', { message: 'Failed to update annotation' });
      }
    });

    /**
     * Delete annotation
     */
    socket.on('annotationDelete', async (data) => {
      try {
        const { annotationId } = data;

        const annotation = isId(annotationId) && await Annotation.findById(annotationId);
        
        if (!annotation) {
          socket.emit('error', { message: 'Annotation not found' });
          return;
        }

        const sessionId = annotation.sessionId.toString();

        // Check ownership or session owner
        const session = await Session.findById(sessionId);
        const isOwner = annotation.userId.toString() === socket.userId;
        const isSessionOwner = session?.owner.toString() === socket.userId;

        if (!isOwner && !isSessionOwner) {
          socket.emit('error', { message: 'Not authorized' });
          return;
        }

        await Annotation.findByIdAndDelete(annotationId);
        await Session.updateOne({ _id: sessionId }, { $pull: { annotations: annotationId } });

        // Broadcast deletion
        io.to(sessionId).emit('annotationDeleted', {
          annotationId,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('Annotation delete error:', error);
        socket.emit('error', { message: 'Failed to delete annotation' });
      }
    });

    /**
     * Chat message
     */
    socket.on('chatMessage', async (data) => {
      try {
        const { sessionId, messageId } = data;
        const message = typeof data.message === 'string' ? data.message.trim() : '';

        if (!message || !sessionId || socket.currentSessionId !== sessionId) {
          return;
        }

        if (message.length > MAX_CHAT_LENGTH) {
          socket.emit('error', { message: `Messages can be at most ${MAX_CHAT_LENGTH} characters` });
          return;
        }

        // Generate message ID if not provided
        const msgId = typeof messageId === 'string' && messageId.length <= 64
          ? messageId
          : crypto.randomBytes(16).toString('hex');

        // Check for duplicate message (prevents double-send)
        if (socketManager.isDuplicateMessage(`${socket.userId}:${msgId}`)) {
          return;
        }

        const session = await Session.findById(sessionId);
        
        if (!session || !session.isParticipant(socket.userId)) {
          return;
        }

        if (!session.settings.allowChat) {
          socket.emit('error', { message: 'Chat disabled' });
          return;
        }

        const chatData = {
          messageId: msgId,
          userId: socket.userId,
          user: publicUser(socket.user),
          message,
          timestamp: Date.now()
        };

        // Broadcast to all in room (including sender for confirmation)
        io.to(sessionId).emit('chatMessage', chatData);
      } catch (error) {
        console.error('Chat message error:', error);
      }
    });

    /**
     * Cursor/pointer position sync
     */
    socket.on('cursorMove', (data) => {
      try {
        const { sessionId, position } = data;

        if (!sessionId || socket.currentSessionId !== sessionId) {
          return;
        }

        // Broadcast to others in the room
        socket.to(sessionId).emit('cursorMove', {
          userId: socket.userId,
          user: {
            name: socket.user.name,
            color: socket.user.color || '#' + Math.floor(Math.random()*16777215).toString(16)
          },
          position,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('Cursor move error:', error);
      }
    });

    /**
     * Save session state
     */
    socket.on('sessionSave', async (data) => {
      try {
        const { sessionId } = data;
        const cameraState = cleanCamera(data.cameraState);

        if (!cameraState || !sessionId || socket.currentSessionId !== sessionId) {
          socket.emit('error', { message: 'Failed to save session' });
          return;
        }

        const session = await Session.findById(sessionId).select('owner participants');
        
        if (!session || !session.canEdit(socket.userId)) {
          socket.emit('error', { message: 'Only the owner and editors can save the view' });
          return;
        }

        await Session.updateOne({ _id: sessionId }, { $set: { cameraState } });

        socket.emit('sessionSaved', {
          success: true,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('Session save error:', error);
        socket.emit('error', { message: 'Failed to save session' });
      }
    });

    /**
     * Leave session
     */
    socket.on('leaveSession', (data) => {
      if (data?.sessionId === socket.requestedSessionId) socket.requestedSessionId = null;
      if (data?.sessionId === socket.currentSessionId) leaveCurrentSession();
    });

    /**
     * Disconnect
     */
    socket.on('disconnect', leaveCurrentSession);
  });
};

export default initializeSocketHandlers;
