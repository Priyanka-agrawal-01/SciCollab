import { useNavigate } from 'react-router-dom';
import { LogOut } from 'lucide-react';
import Avatar from './Avatar';
import Logo from './Logo';
import useAuthStore from '../store/authStore';

const Navbar = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Logo to="/dashboard" />
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex min-w-0 items-center gap-2.5" title={user?.name}>
            <Avatar id={user?._id} name={user?.name} />
            <span className="hidden max-w-[12rem] truncate font-medium sm:inline">{user?.name}</span>
          </span>
          <button onClick={handleLogout} aria-label="Sign out" className="btn px-3 hover:bg-field">
            <LogOut className="h-5 w-5" />
            <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
      </div>
    </header>
  );
};

export default Navbar;
