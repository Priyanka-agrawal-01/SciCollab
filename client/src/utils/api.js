import axios from 'axios';

const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000/api').replace(/\/+$/, '');

// Sent when the server no longer accepts the saved login; the auth store listens for it
export const LOGIN_EXPIRED_EVENT = 'scicollab:login-expired';

// Create axios instance
const api = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json'
  }
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor to handle errors
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // The saved login is no longer valid. A 401 from the login form itself only means a wrong
    // password, which the form shows.
    const isAuthForm = ['/auth/login', '/auth/register'].includes(error.config?.url);
    if (error.response?.status === 401 && !isAuthForm) {
      window.dispatchEvent(new Event(LOGIN_EXPIRED_EVENT));
    }
    return Promise.reject(error);
  }
);

/**
 * Message to show for a failed request
 */
export const getErrorMessage = (error, fallback = 'Something went wrong') => {
  if (error.response?.data?.message) return error.response.data.message;
  if (error.request && !error.response) {
    return "Can't reach the server. It may be starting up, so please try again in a minute.";
  }
  return fallback;
};

// Auth APIs
export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  getProfile: () => api.get('/auth/me'),
  verifyToken: () => api.get('/auth/verify')
};

// File APIs
export const fileAPI = {
  upload: (formData, onProgress) => {
    return api.post('/files/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data'
      },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const percentCompleted = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(percentCompleted);
        }
      }
    });
  },
  getMyFiles: () => api.get('/files/my-files'),
  getMetadata: (fileId) => api.get(`/files/${fileId}/metadata`),
  getStreamUrl: (fileId) => `${API_URL}/files/${fileId}/stream`,
  delete: (fileId) => api.delete(`/files/${fileId}`)
};

// Session APIs
export const sessionAPI = {
  create: (data) => api.post('/sessions', data),
  getMySessions: () => api.get('/sessions/my-sessions'),
  getById: (sessionId) => api.get(`/sessions/${sessionId}`),
  getAnnotations: (sessionId) => api.get(`/sessions/${sessionId}/annotations`),
  delete: (sessionId) => api.delete(`/sessions/${sessionId}`),
  createInvite: (sessionId, data = {}) => api.post(`/sessions/${sessionId}/invite`, data),
  getInvites: (sessionId) => api.get(`/sessions/${sessionId}/invitations`),
  revokeInvite: (invitationId) => api.delete(`/sessions/invitations/${invitationId}`),
  acceptInvite: (inviteToken) => api.post(`/sessions/join/${encodeURIComponent(inviteToken)}`),
  getNotes: (sessionId) => api.get(`/sessions/${sessionId}/notes`),
  addNote: (sessionId, content) => api.post(`/sessions/${sessionId}/notes`, { content }),
  updateNote: (sessionId, noteId, content) => api.put(`/sessions/${sessionId}/notes/${noteId}`, { content }),
  deleteNote: (sessionId, noteId) => api.delete(`/sessions/${sessionId}/notes/${noteId}`)
};

// Annotation APIs
export const annotationAPI = {
  create: (data) => api.post('/annotations', data),
  getById: (annotationId) => api.get(`/annotations/${annotationId}`),
  update: (annotationId, data) => api.put(`/annotations/${annotationId}`, data),
  delete: (annotationId) => api.delete(`/annotations/${annotationId}`),
  getBySession: (sessionId) => api.get(`/annotations/session/${sessionId}`)
};

export default api;
