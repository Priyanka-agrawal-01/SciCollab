import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import Landing from './pages/Landing';
import Login from './pages/Login';
import Register from './pages/Register';
import ErrorBoundary from './components/ErrorBoundary';
import GuestRoute from './components/GuestRoute';
import PageLoader from './components/PageLoader';
import ProtectedRoute from './components/ProtectedRoute';
import useAuthStore from './store/authStore';

// Loaded when first opened; the session page brings in the large 3D library
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Session = lazy(() => import('./pages/Session'));
const JoinSession = lazy(() => import('./pages/JoinSession'));
const DemoDashboard = lazy(() => import('./pages/DemoDashboard'));

const protect = (page) => <ProtectedRoute>{page}</ProtectedRoute>;
const guestOnly = (page) => <GuestRoute>{page}</GuestRoute>;

function App() {
  // Check once on startup that the saved login is still valid
  useEffect(() => {
    const { isAuthenticated, verifyToken } = useAuthStore.getState();
    if (isAuthenticated) verifyToken();
  }, []);

  return (
    <>
      <ErrorBoundary>
        <Router>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={guestOnly(<Landing />)} />
              <Route path="/login" element={guestOnly(<Login />)} />
              <Route path="/register" element={guestOnly(<Register />)} />
              <Route path="/demo" element={<DemoDashboard />} />
              <Route path="/demo/:sessionId" element={<Session demo />} />
              <Route path="/demo-dashboard" element={<Navigate to="/demo" replace />} />
              <Route path="/join/:token" element={protect(<JoinSession />)} />
              <Route path="/dashboard" element={protect(<Dashboard />)} />
              <Route path="/session/:sessionId" element={protect(<Session />)} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Router>
      </ErrorBoundary>

      <Toaster
        position="top-center"
        toastOptions={{
          duration: 3000,
          style: {
            background: '#111316',
            color: '#fff',
            borderRadius: '12px'
          },
          success: { iconTheme: { primary: '#3fcf8e', secondary: '#111316' } },
          error: { duration: 4000, iconTheme: { primary: '#ff6a4d', secondary: '#111316' } }
        }}
      />
    </>
  );
}

export default App;
