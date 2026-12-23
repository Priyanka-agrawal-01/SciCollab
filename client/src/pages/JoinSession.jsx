import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import CosmicBackground from '../components/CosmicBackground';
import { getErrorMessage, sessionAPI } from '../utils/api';

const JoinSession = () => {
  const { token } = useParams();
  const navigate = useNavigate();
  const [errorMessage, setErrorMessage] = useState('');
  const requestedToken = useRef(null);

  useEffect(() => {
    // Accept each invitation once, even if React runs this effect twice (development mode)
    if (requestedToken.current === token) return;
    requestedToken.current = token;
    setErrorMessage('');

    sessionAPI.acceptInvite(token)
      .then(({ data }) => {
        const { session, role } = data.data;
        toast.success(`Joined "${session.name}" as ${role}`);
        navigate(`/session/${session._id}`, { replace: true });
      })
      .catch((error) => {
        setErrorMessage(getErrorMessage(error, 'This invitation could not be opened.'));
      });
  }, [token, navigate]);

  const retry = () => {
    requestedToken.current = null;
    navigate(0);
  };

  return (
    <div className="min-h-screen cosmic-bg flex items-center justify-center p-4">
      <CosmicBackground />
      <div className="max-w-md w-full glass-card p-8 text-center relative z-10">
        {errorMessage ? (
          <>
            <AlertCircle className="w-14 h-14 text-red-400 mx-auto mb-4" />
            <h1 className="text-2xl font-display font-bold text-white mb-2">Unable to join</h1>
            <p className="text-white/70 mb-6">{errorMessage}</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button onClick={retry} className="btn btn-secondary">Try again</button>
              <Link to="/dashboard" className="btn btn-primary">Go to dashboard</Link>
            </div>
          </>
        ) : (
          <>
            <Loader2 className="w-14 h-14 text-cosmic-400 mx-auto mb-4 animate-spin" />
            <h1 className="text-2xl font-display font-bold text-white mb-2">Joining session...</h1>
            <p className="text-white/70">Please wait while we check your invitation</p>
          </>
        )}
      </div>
    </div>
  );
};

export default JoinSession;
