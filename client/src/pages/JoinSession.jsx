import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import Logo from '../components/Logo';
import PageLoader from '../components/PageLoader';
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

  if (!errorMessage) return <PageLoader label="Joining the session..." />;

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 p-5">
      <Logo />
      <main className="panel w-full max-w-md text-center">
        <h1 className="mb-2 text-2xl">Unable to join</h1>
        <p className="mb-6 text-muted">{errorMessage}</p>
        <div className="flex flex-wrap justify-center gap-3">
          <Link to="/dashboard" className="btn btn-primary">Go to dashboard</Link>
          <button onClick={retry} className="btn btn-secondary">Try again</button>
        </div>
      </main>
    </div>
  );
};

export default JoinSession;
