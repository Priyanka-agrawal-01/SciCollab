import { create } from 'zustand';

const useSessionStore = create((set) => ({
  // Current session data
  currentSession: null,
  annotations: [],
  activeUsers: [],
  chatMessages: [],
  
  // UI state
  isConnected: false,

  // Set current session
  setCurrentSession: (session) => set({ currentSession: session }),

  // Merge the changes returned by `update(currentSession)` into the current session
  updateCurrentSession: (update) => set((state) => (
    state.currentSession
      ? { currentSession: { ...state.currentSession, ...update(state.currentSession) } }
      : {}
  )),

  // Set annotations
  setAnnotations: (annotations) => set({ annotations }),

  // Add annotation
  addAnnotation: (annotation) => set((state) => ({
    annotations: [...state.annotations.filter(a => a._id !== annotation._id), annotation]
  })),

  // Update annotation
  updateAnnotation: (annotationId, updates) => set((state) => ({
    annotations: state.annotations.map(a =>
      a._id === annotationId ? { ...a, ...updates } : a
    )
  })),

  // Remove annotation
  removeAnnotation: (annotationId) => set((state) => ({
    annotations: state.annotations.filter(a => a._id !== annotationId)
  })),

  // Set active users
  setActiveUsers: (activeUsers) => set({ activeUsers }),

  // Add active user
  addActiveUser: (userId) => set((state) => ({
    activeUsers: [...new Set([...state.activeUsers, userId])]
  })),

  // Remove active user
  removeActiveUser: (userId) => set((state) => ({
    activeUsers: state.activeUsers.filter(id => id !== userId)
  })),

  // Add chat message
  addChatMessage: (message) => set((state) => ({
    chatMessages: state.chatMessages.some(m => m.messageId === message.messageId)
      ? state.chatMessages
      : [...state.chatMessages, message]
  })),

  // Set connection status
  setConnected: (isConnected) => set({ isConnected }),

  // Reset session
  resetSession: () => set({
    currentSession: null,
    annotations: [],
    activeUsers: [],
    chatMessages: [],
    isConnected: false
  })
}));

export default useSessionStore;
