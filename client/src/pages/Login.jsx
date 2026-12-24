import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import AuthLayout from '../components/AuthLayout';
import useAuthStore from '../store/authStore';

const Login = () => {
  const location = useLocation(); // state.from is the page to continue to, e.g. an invitation
  const { login, isLoading, error, clearError } = useAuthStore();
  const isInvited = location.state?.from?.startsWith('/join/');

  // Don't show an error left over from the other form
  useEffect(() => clearError, [clearError]);

  const [formData, setFormData] = useState({ email: '', password: '' });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    clearError();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    const result = await login(formData.email, formData.password);

    if (result.success) {
      toast.success("You're signed in");
    } else {
      toast.error(result.error || 'Sign in failed');
    }
  };

  return (
    <AuthLayout
      title="Sign in"
      error={error}
      notice={isInvited && 'Sign in or create an account to join the session you were invited to.'}
      footer={(
        <>
          Don&apos;t have an account?{' '}
          <Link to="/register" state={location.state} className="font-medium text-ink underline underline-offset-4">
            Sign up
          </Link>
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="email" className="label">Email</label>
          <input
            type="email"
            id="email"
            name="email"
            autoComplete="email"
            value={formData.email}
            onChange={handleChange}
            required
            className="input"
            placeholder="you@example.com"
          />
        </div>
        <div>
          <label htmlFor="password" className="label">Password</label>
          <input
            type="password"
            id="password"
            name="password"
            autoComplete="current-password"
            value={formData.password}
            onChange={handleChange}
            required
            className="input"
          />
        </div>
        <button type="submit" disabled={isLoading} className="btn btn-primary min-h-[52px] w-full">
          {isLoading && <span className="spinner h-4 w-4"></span>}
          {isLoading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Login;
