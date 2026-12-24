import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Box, Check, Link2, Plus, Trash2, Upload } from 'lucide-react';
import Navbar from '../components/Navbar';
import PageLoader from '../components/PageLoader';
import { fileAPI, getErrorMessage, sessionAPI } from '../utils/api';
import { copyText } from '../utils/clipboard';
import { MAX_UPLOAD_MB, MODEL_FILE_TYPES } from '../utils/scene';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';

const formatFileSize = (bytes) => {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
};

const formatDate = (date) => {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric'
  });
};

const Dashboard = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [files, setFiles] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [isCreating, setIsCreating] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const [showCreateSession, setShowCreateSession] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [sessionName, setSessionName] = useState('');
  const [inviteToken, setInviteToken] = useState('');
  const [isJoining, setIsJoining] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(null);
  const [generatingInvite, setGeneratingInvite] = useState(null); // id of the session a link is being created for

  const loadDashboardData = useCallback(async () => {
    try {
      setIsLoading(true);
      setLoadError('');
      const [filesRes, sessionsRes] = await Promise.all([
        fileAPI.getMyFiles(),
        sessionAPI.getMySessions()
      ]);
      setFiles(filesRes.data.data.files || []);
      setSessions(sessionsRes.data.data.sessions || []);
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Failed to load your files and sessions'));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboardData();
  }, [loadDashboardData]);

  const isSessionOwner = (session) => (session.owner?._id || session.owner) === user?._id;

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // so choosing the same file again works, e.g. after a failed upload
    if (!file) return;

    const fileExt = '.' + file.name.split('.').pop().toLowerCase();

    if (!MODEL_FILE_TYPES.includes(fileExt)) {
      toast.error(`File type not supported. Allowed: ${MODEL_FILE_TYPES.join(', ')}`);
      return;
    }

    if (file.size > MAX_UPLOAD_MB * 1024 * 1024) {
      toast.error(`This file is ${formatFileSize(file.size)}. The maximum is ${MAX_UPLOAD_MB} MB.`);
      return;
    }

    try {
      setIsUploading(true);
      setUploadProgress(0);

      const formData = new FormData();
      formData.append('file', file);

      const response = await fileAPI.upload(formData, (progress) => {
        setUploadProgress(progress);
      });

      const uploaded = response.data.data.file;
      toast.success('Model uploaded');
      setFiles((prev) => [uploaded, ...prev]);

      // Continue with the next step: a session for the new model
      setSelectedFile(uploaded);
      setSessionName((prev) => prev || file.name.replace(/\.[^.]+$/, '').slice(0, 100));
      setShowCreateSession(true);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Upload failed'));
    } finally {
      setIsUploading(false);
    }
  };

  const handleCreateSession = async () => {
    if (isCreating) return;
    if (!selectedFile || !sessionName.trim()) {
      toast.error('Please select a file and enter a session name');
      return;
    }

    try {
      setIsCreating(true);
      const response = await sessionAPI.create({
        name: sessionName.trim(),
        fileId: selectedFile._id,
        isPublic: false
      });

      toast.success('Session created');
      const newSession = response.data.data.session;
      navigate(`/session/${newSession._id}`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to create session'));
      setIsCreating(false);
    }
  };

  const handleDeleteFile = async (fileId) => {
    if (!confirm('Are you sure you want to delete this file?')) return;

    try {
      await fileAPI.delete(fileId);
      toast.success('File deleted');
      setFiles((prev) => prev.filter(f => f._id !== fileId));
      if (selectedFile?._id === fileId) setSelectedFile(null);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete file'));
    }
  };

  const handleJoinSession = async () => {
    if (!inviteToken.trim()) {
      toast.error('Please paste an invitation link');
      return;
    }

    // Accept the full link (http://.../join/abc123) or just the code at the end
    const code = inviteToken.trim().split('/join/').pop().replace(/[/?#].*$/, '');

    try {
      setIsJoining(true);
      const { data } = await sessionAPI.acceptInvite(code);
      const session = data.data.session;
      toast.success(`Joined session: ${session.name}`);
      navigate(`/session/${session._id}`);
    } catch (error) {
      toast.error(getErrorMessage(error, 'Invalid or expired invitation'));
    } finally {
      setIsJoining(false);
    }
  };

  // Quick single-use viewer link; the Invite dialog inside the session has more options
  const handleGenerateInvite = async (sessionId) => {
    if (generatingInvite) return;

    try {
      setGeneratingInvite(sessionId);
      const { data } = await sessionAPI.createInvite(sessionId);
      const { inviteUrl } = data.data.invitation;

      if (await copyText(inviteUrl)) {
        setCopiedInvite(sessionId);
        toast.success('Viewer invite link for one person copied!');
        setTimeout(() => setCopiedInvite(null), 2000);
      } else {
        window.prompt('Copy this invite link:', inviteUrl);
      }
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to generate invitation'));
    } finally {
      setGeneratingInvite(null);
    }
  };

  const handleDeleteSession = async (sessionId, sessionName) => {
    if (!confirm(`Are you sure you want to delete "${sessionName}"? This action cannot be undone.`)) {
      return;
    }

    try {
      await sessionAPI.delete(sessionId);
      setSessions((prev) => prev.filter(s => s._id !== sessionId));
      toast.success('Session deleted');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete session'));
    }
  };

  return (
    <div className="min-h-dvh">
      <Navbar />

      {isLoading ? <PageLoader className="h-[60vh]" /> : (
        <main className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 sm:pt-10">
          <h1 className="mb-7 text-4xl sm:text-5xl">Dashboard</h1>

          {loadError && (
            <div role="alert" className="mb-5 flex flex-col justify-between gap-3 rounded-panel bg-danger-soft p-5 text-danger sm:flex-row sm:items-center">
              <span>{loadError}</span>
              <button onClick={loadDashboardData} className="btn btn-secondary shrink-0">Try again</button>
            </div>
          )}

          <div className="mb-10 grid grid-cols-1 gap-5 md:grid-cols-2">
            <section className="panel">
              <h2 className="mb-1 text-xl">Upload a 3D model</h2>
              <p className="mb-4 text-sm text-muted">
                {MODEL_FILE_TYPES.map((type) => type.slice(1).toUpperCase()).join(', ')}, up to {MAX_UPLOAD_MB} MB
              </p>
              <label className={`btn btn-primary w-full cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent-deep sm:w-auto ${isUploading ? 'opacity-60' : 'hover:bg-[#30353c]'}`}>
                <Upload className="h-5 w-5" />
                {isUploading ? `Uploading... ${uploadProgress}%` : 'Choose file'}
                <input
                  type="file"
                  accept={MODEL_FILE_TYPES.join(',')}
                  onChange={handleFileUpload}
                  disabled={isUploading}
                  className="sr-only"
                />
              </label>
              {isUploading && (
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-field">
                  <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${uploadProgress}%` }}></div>
                </div>
              )}
            </section>

            <section className="panel">
              <h2 className="mb-1 text-xl">Join with an invitation</h2>
              <p className="mb-4 text-sm text-muted">Paste the link someone sent you, or just the code at its end</p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  placeholder="Invitation link"
                  aria-label="Invitation link"
                  value={inviteToken}
                  onChange={(e) => setInviteToken(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleJoinSession()}
                  className="input flex-1"
                  disabled={isJoining}
                />
                <button onClick={handleJoinSession} disabled={isJoining || !inviteToken.trim()} className="btn btn-primary shrink-0">
                  {isJoining ? 'Joining...' : 'Join session'}
                </button>
              </div>
            </section>
          </div>

          <section className="mb-10">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl">My sessions</h2>
              <button
                onClick={() => setShowCreateSession(!showCreateSession)}
                aria-expanded={showCreateSession}
                className="btn btn-primary"
              >
                <Plus className="h-5 w-5" />
                New session
              </button>
            </div>

            {showCreateSession && (
              <div className="panel mb-5">
                <h3 className="mb-4 text-xl">Create a session</h3>
                {files.length === 0 && (
                  <p className="mb-4 rounded-xl bg-field px-4 py-3 text-sm">Upload a 3D model first, then pick it here.</p>
                )}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <label>
                    <span className="label">Session name</span>
                    <input
                      type="text"
                      maxLength={100}
                      value={sessionName}
                      onChange={(e) => setSessionName(e.target.value)}
                      className="input"
                    />
                  </label>
                  <label>
                    <span className="label">3D model</span>
                    <select
                      value={selectedFile?._id || ''}
                      onChange={(e) => setSelectedFile(files.find(f => f._id === e.target.value) || null)}
                      className="input"
                    >
                      <option value="">Select a file</option>
                      {files.map((file) => (
                        <option key={file._id} value={file._id}>
                          {file.originalName} ({formatFileSize(file.size)})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="mt-5 flex flex-wrap gap-3">
                  <button onClick={handleCreateSession} disabled={isCreating} className="btn btn-primary">
                    {isCreating ? 'Creating...' : 'Create session'}
                  </button>
                  <button onClick={() => setShowCreateSession(false)} className="btn btn-secondary">Cancel</button>
                </div>
              </div>
            )}

            {sessions.length === 0 && !loadError ? (
              <p className="panel text-muted">No sessions yet. Upload a model to start your first one.</p>
            ) : (
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {sessions.map((session) => (
                  <li key={session._id} className="flex flex-col rounded-panel bg-white transition-shadow hover:shadow-float">
                    <Link to={`/session/${session._id}`} className="block flex-1 rounded-panel p-5">
                      <h3 className="truncate text-lg" title={session.name}>{session.name}</h3>
                      <p className="mt-1 text-sm text-muted">
                        {session.participants?.length || 0} {session.participants?.length === 1 ? 'person' : 'people'}, created {formatDate(session.createdAt)}
                      </p>
                      <p className="mt-3 text-sm font-medium">{isSessionOwner(session) ? 'Yours' : 'Shared with you'}</p>
                    </Link>
                    {/* Only the owner can invite people or delete the session */}
                    {isSessionOwner(session) && (
                      <div className="flex gap-2 px-3 pb-3">
                        <button
                          onClick={() => handleGenerateInvite(session._id)}
                          disabled={!!generatingInvite}
                          title="Copy a viewer link for one person"
                          className="btn flex-1 bg-field text-sm enabled:hover:bg-line"
                        >
                          {copiedInvite === session._id ? <Check className="h-4 w-4" /> : <Link2 className="h-4 w-4" />}
                          {copiedInvite === session._id ? 'Copied' : generatingInvite === session._id ? 'Creating link...' : 'Copy invite link'}
                        </button>
                        <button
                          onClick={() => handleDeleteSession(session._id, session.name)}
                          aria-label={`Delete session ${session.name}`}
                          title="Delete session"
                          className="btn-icon text-danger enabled:hover:bg-danger-soft"
                        >
                          <Trash2 className="h-5 w-5" />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section>
            <h2 className="mb-4 text-2xl">My files</h2>
            {files.length === 0 && !loadError ? (
              <p className="panel text-muted">No files yet. The models you upload are kept here.</p>
            ) : (
              <ul className="divide-y divide-line rounded-panel bg-white px-2">
                {files.map((file) => (
                  <li key={file._id} className="flex items-center gap-3 py-2 pl-3">
                    <Box className="h-6 w-6 shrink-0 text-muted" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium" title={file.originalName}>{file.originalName}</p>
                      <p className="text-sm text-muted">{formatFileSize(file.size)}, {formatDate(file.createdAt)}</p>
                    </div>
                    <button
                      onClick={() => handleDeleteFile(file._id)}
                      title="Delete file"
                      aria-label={`Delete file ${file.originalName}`}
                      className="btn-icon text-danger enabled:hover:bg-danger-soft"
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </main>
      )}
    </div>
  );
};

export default Dashboard;
