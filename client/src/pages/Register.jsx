import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import AuthLayout from '../components/AuthLayout';
import useAuthStore from '../store/authStore';

const Register = () => {
  const location = useLocation(); // state.from is the page to continue to, e.g. an invitation
  const { register, isLoading, error, clearError } = useAuthStore();
  const isInvited = location.state?.from?.startsWith('/join/');

  // Don't show an error left over from the other form
  useEffect(() => clearError, [clearError]);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: ''
  });

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    clearError();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (formData.password !== formData.confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    if (formData.password.length < 6) {
      toast.error('Password must be at least 6 characters');
      return;
    }

    const result = await register(formData.name, formData.email, formData.password);

    if (result.success) {
      toast.success('Your account is ready');
    } else {
      toast.error(result.error || 'Sign up failed');
    }
  };

  return (
    <AuthLayout
      title="Create account"
      error={error}
      notice={isInvited && 'Create an account to join the session you were invited to.'}
      footer={(
        <>
          Already have an account?{' '}
          <Link to="/login" state={location.state} className="font-medium text-ink underline underline-offset-4">
            Sign in
          </Link>
        </>
      )}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="name" className="label">Full name</label>
          <input
            type="text"
            id="name"
            name="name"
            autoComplete="name"
            minLength={2}
            maxLength={50}
            value={formData.name}
            onChange={handleChange}
            required
            className="input"
          />
        </div>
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
            autoComplete="new-password"
            aria-describedby="password-hint"
            value={formData.password}
            onChange={handleChange}
            required
            minLength={6}
            className="input"
          />
          <p id="password-hint" className="mt-1.5 text-xs text-muted">At least 6 characters</p>
        </div>
        <div>
          <label htmlFor="confirmPassword" className="label">Confirm password</label>
          <input
            type="password"
            id="confirmPassword"
            name="confirmPassword"
            autoComplete="new-password"
            value={formData.confirmPassword}
            onChange={handleChange}
            required
            className="input"
          />
        </div>
        <button type="submit" disabled={isLoading} className="btn btn-primary min-h-[52px] w-full">
          {isLoading && <span className="spinner h-4 w-4"></span>}
          {isLoading ? 'Creating account...' : 'Create account'}
        </button>
      </form>
    </AuthLayout>
  );
};

export default Register;
