import { Component } from 'react';

/**
 * Shows a readable message instead of a blank page when something in the app crashes
 */
class ErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, info) {
    console.error('Page crashed:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <div className="min-h-screen bg-dark-bg-primary flex items-center justify-center p-6">
        <div className="max-w-md text-center">
          <h1 className="text-2xl font-bold text-white mb-2">Something went wrong</h1>
          <p className="text-white/70 mb-6">
            This page ran into a problem. Your saved work is safe. Reloading usually fixes it.
          </p>
          <div className="flex justify-center gap-3">
            <button onClick={() => window.location.reload()} className="btn btn-primary">Reload</button>
            <a href="/" className="btn btn-secondary">Go to home</a>
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
