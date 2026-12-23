/**
 * Tracks who is connected to which session, and filters out chat messages sent twice.
 * A person can have the same session open in several tabs or devices: they count as active
 * until the last one closes.
 */
class SocketManager {
  constructor() {
    this.sessions = new Map(); // sessionId -> Map of userId -> Set of socket ids
    this.messageCache = new Map(); // messageId -> time received
    this.MESSAGE_CACHE_TTL = 5000; // 5 seconds
  }

  /**
   * Resolves to the active users and whether this is the user's first connection to the session
   */
  joinSession(sessionId, userId, socketId) {
    if (!this.sessions.has(sessionId)) this.sessions.set(sessionId, new Map());
    const users = this.sessions.get(sessionId);

    const isNewJoin = !users.has(userId);
    if (isNewJoin) users.set(userId, new Set());
    users.get(userId).add(socketId);

    return { sessionUsers: this.getSessionUserIds(sessionId), isNewJoin };
  }

  /**
   * Returns true when this was the user's last connection to the session
   */
  leaveSession(sessionId, userId, socketId) {
    const users = this.sessions.get(sessionId);
    const sockets = users?.get(userId);
    if (!sockets?.delete(socketId) || sockets.size > 0) return false;

    users.delete(userId);
    if (users.size === 0) this.sessions.delete(sessionId);
    return true;
  }

  getSessionUserIds(sessionId) {
    return [...(this.sessions.get(sessionId)?.keys() || [])];
  }

  isDuplicateMessage(messageId) {
    const now = Date.now();
    for (const [id, receivedAt] of this.messageCache) {
      if (now - receivedAt > this.MESSAGE_CACHE_TTL) this.messageCache.delete(id);
    }

    if (this.messageCache.has(messageId)) return true;
    this.messageCache.set(messageId, now);
    return false;
  }
}

// Singleton instance
const socketManager = new SocketManager();

export default socketManager;
