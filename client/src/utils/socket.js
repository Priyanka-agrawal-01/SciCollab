import { io } from 'socket.io-client';
import { isDemoSession } from './demoData';
import { SOCKET_URL } from './serverUrl';

let socket = null;
let socketToken = null;
let activeSessionId = null; // session to re-enter after a lost connection
let joinedSessionId = null; // session the server has confirmed we are in

/**
 * Initialize socket connection
 */
export const initSocket = (token) => {
  if (!token) return null;

  // Reuse the connection, also while it is still connecting
  if (socket && socketToken === token) {
    if (socket.disconnected && !socket.active) socket.connect();
    return socket;
  }
  disconnectSocket();

  socketToken = token;
  socket = io(SOCKET_URL, {
    auth: {
      token
    },
    // Polling needs every request to reach the same server process, which Vercel doesn't guarantee
    transports: ['websocket'],
    // Keep trying: a sleeping or redeploying server can take a minute to come back
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 10000
  });

  // The server forgets which session a connection was in, so enter it again on every (re)connect
  socket.on('connect', () => {
    if (activeSessionId) socket.emit('joinSession', { sessionId: activeSessionId });
  });

  socket.on('sessionJoined', ({ session }) => {
    joinedSessionId = session._id;
  });

  socket.on('disconnect', () => {
    joinedSessionId = null;
  });

  socket.on('connect_error', (error) => {
    console.warn('Socket connection error:', error.message);
  });

  return socket;
};

// Only send while the server has us in the session. The page pauses editing until then, because
// changes queued while offline would arrive before we are back in the session and be refused.
// Demo sessions are never joined, so nothing is sent for them.
const send = (event, payload) => {
  if (socket?.connected && joinedSessionId === payload.sessionId) socket.emit(event, payload);
};

/**
 * Disconnect socket
 */
export const disconnectSocket = () => {
  if (socket) {
    socket.disconnect();
    socket = null;
    socketToken = null;
    joinedSessionId = null;
  }
};

/**
 * Join a session
 */
export const joinSession = (sessionId) => {
  if (!socket || isDemoSession(sessionId)) return;
  activeSessionId = sessionId;
  // While still connecting, the connect handler joins
  if (socket.connected) socket.emit('joinSession', { sessionId });
};

/**
 * Leave a session
 */
export const leaveSession = (sessionId) => {
  if (activeSessionId === sessionId) activeSessionId = null;
  if (joinedSessionId === sessionId) joinedSessionId = null;
  if (socket?.connected && !isDemoSession(sessionId)) socket.emit('leaveSession', { sessionId });
};

/**
 * Send camera movement
 */
export const sendCameraMove = (sessionId, camera) => {
  send('cameraMove', { sessionId, camera });
};

/**
 * Add annotation
 */
export const addAnnotation = (sessionId, coords, text, color, type) => {
  send('annotationAdd', {
    sessionId,
    coords,
    text,
    color,
    type
  });
};

/**
 * Send chat message
 */
export const sendChatMessage = (sessionId, message) => {
  send('chatMessage', { sessionId, message });
};

/**
 * Save session state
 */
export const saveSession = (sessionId, cameraState) => {
  send('sessionSave', { sessionId, cameraState });
};

/**
 * Send new points of an in-progress stroke (real-time); points are [x, y, z] in model space
 */
export const sendDrawStroke = (sessionId, strokeId, points, color) => {
  send('drawStroke', { sessionId, strokeId, points, color });
};

/**
 * Send the finished stroke (saved to DB)
 */
export const sendDrawEnd = (sessionId, strokeId, path, color) => {
  send('drawEnd', { sessionId, strokeId, path, color });
};

/**
 * Clear all drawings (owner only)
 */
export const clearDrawings = (sessionId) => {
  send('clearDrawings', { sessionId });
};

/**
 * Update the shared model transform or material overrides
 */
export const updateModel = (sessionId, changes) => {
  send('modelUpdate', { sessionId, changes });
};

/**
 * Add a shape to the session (saved and sent to everyone else)
 */
export const addShape = (sessionId, shape) => {
  send('shapeAdd', { sessionId, shape });
};

/**
 * Update a shape's transform, material or name
 */
export const updateShape = (sessionId, shapeId, changes) => {
  send('shapeUpdate', { sessionId, shapeId, changes });
};

/**
 * Delete a shape from the session
 */
export const deleteShape = (sessionId, shapeId) => {
  send('shapeDelete', { sessionId, shapeId });
};

/**
 * Subscribe to socket events
 */
export const onSocketEvent = (event, callback) => {
  socket?.on(event, callback);
};

/**
 * Unsubscribe from socket events
 */
export const offSocketEvent = (event, callback) => {
  socket?.off(event, callback);
};
