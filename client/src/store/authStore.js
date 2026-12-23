import { create } from 'zustand';
import { authAPI, getErrorMessage, LOGIN_EXPIRED_EVENT } from '../utils/api';
import { initSocket, disconnectSocket } from '../utils/socket';

// The old demo stored this placeholder as a login; it never worked on the real pages
if (localStorage.getItem('demoMode')) {
  ['demoMode', 'token', 'user'].forEach((key) => localStorage.removeItem(key));
}

const readSavedUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user'));
  } catch {
    return null;
  }
};

const savedUser = readSavedUser();
const savedToken = localStorage.getItem('token');

const useAuthStore = create((set, get) => ({
  user: savedUser,
  token: savedToken,
  // Pages need both, so a half-saved login counts as signed out
  isAuthenticated: !!savedToken && !!savedUser,
  isLoading: false,
  error: null,

  // Register
  register: async (name, email, password) => {
    set({ isLoading: true, error: null });
    try {
      const response = await authAPI.register({ name, email, password });
      const { user, token } = response.data.data;
      
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      
      // Initialize socket
      initSocket(token);
      
      set({
        user,
        token,
        isAuthenticated: true,
        isLoading: false
      });
      
      return { success: true };
    } catch (error) {
      const errorMessage = getErrorMessage(error, 'Registration failed');
      set({ error: errorMessage, isLoading: false });
      return { success: false, error: errorMessage };
    }
  },

  // Login
  login: async (email, password) => {
    set({ isLoading: true, error: null });
    try {
      const response = await authAPI.login({ email, password });
      const { user, token } = response.data.data;
      
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      
      // Initialize socket
      initSocket(token);
      
      set({
        user,
        token,
        isAuthenticated: true,
        isLoading: false
      });
      
      return { success: true };
    } catch (error) {
      const errorMessage = getErrorMessage(error, 'Login failed');
      set({ error: errorMessage, isLoading: false });
      return { success: false, error: errorMessage };
    }
  },

  // Logout
  logout: () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    disconnectSocket();
    
    set({
      user: null,
      token: null,
      isAuthenticated: false,
      error: null
    });
  },

  // Verify token
  verifyToken: async () => {
    const token = get().token;
    if (!token) {
      set({ isAuthenticated: false });
      return false;
    }

    try {
      const response = await authAPI.verifyToken();
      const user = response.data.data.user;
      
      localStorage.setItem('user', JSON.stringify(user));
      set({ user, isAuthenticated: true });
      
      return true;
    } catch {
      // A rejected login is handled by LOGIN_EXPIRED_EVENT below. Anything else (server starting up,
      // no internet) must not sign the person out.
      return false;
    }
  },

  // Clear error
  clearError: () => set({ error: null })
}));

window.addEventListener(LOGIN_EXPIRED_EVENT, () => useAuthStore.getState().logout());

export default useAuthStore;
