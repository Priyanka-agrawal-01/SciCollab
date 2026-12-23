import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Upload, Plus, Folder, Users, Calendar, Trash2, Key, Copy, Check } from 'lucide-react';
import Navbar from '../components/Navbar';
import CosmicBackground from '../components/CosmicBackground';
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
      toast.success('File uploaded successfully!');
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

      toast.success('Session created successfully!');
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
      toast.error('Please enter an invitation token');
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
      toast.success('Session deleted successfully');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete session'));
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen cosmic-bg relative overflow-hidden">
        <CosmicBackground />
        <Navbar />
        <div className="flex items-center justify-center h-[calc(100vh-4rem)] relative z-10">
          <div className="w-16 h-16 border-4 border-cosmic-500 border-t-transparent rounded-full animate-spin shadow-cosmic"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen cosmic-bg relative overflow-hidden">
      <CosmicBackground />
      <Navbar />
      
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 relative z-10">
        {/* Header */}
        <div className="mb-8 animate-slide-down">
          <h1 className="text-4xl font-display font-bold gradient-text-animated glow-text">Dashboard</h1>
          <p className="text-white/70 mt-2 text-lg">Manage your files and collaboration sessions</p>
        </div>

        {loadError && (
          <div role="alert" className="mb-8 p-4 bg-red-500/20 border border-red-500/50 text-red-100 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <span>{loadError}</span>
            <button onClick={loadDashboardData} className="btn btn-secondary shrink-0">Try again</button>
          </div>
        )}

        {/* Upload Section */}
        <div className="card card-3d mb-8 animate-slide-up">
          <h2 className="text-xl font-display font-semibold text-white mb-4 flex items-center space-x-2">
            <Upload className="w-6 h-6 text-cosmic-400" />
            <span>Upload 3D Model</span>
          </h2>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
            <label className="self-start btn btn-primary cursor-pointer flex items-center space-x-2">
              <Upload className="w-5 h-5" />
              <span>{isUploading ? 'Uploading...' : 'Choose File'}</span>
              <input
                type="file"
                accept={MODEL_FILE_TYPES.join(',')}
                onChange={handleFileUpload}
                disabled={isUploading}
                className="hidden"
              />
            </label>
            <span className="text-sm text-white/70">
              Supported: {MODEL_FILE_TYPES.join(', ')} (Max {MAX_UPLOAD_MB} MB)
            </span>
          </div>
          {isUploading && (
            <div className="mt-4">
              <div className="w-full bg-white/10 rounded-full h-2 overflow-hidden">
                <div 
                  className="bg-gradient-to-r from-cosmic-500 to-cosmic-400 h-2 rounded-full transition-all duration-300 shadow-glow-sm"
                  style={{ width: `${uploadProgress}%` }}
                ></div>
              </div>
              <p className="text-sm text-white/70 mt-1">{uploadProgress}%</p>
            </div>
          )}
        </div>

        {/* Join Session Section */}
        <div className="card card-3d mb-8 animate-slide-up" style={{ animationDelay: '0.1s' }}>
          <h2 className="text-xl font-display font-semibold text-white mb-4 flex items-center space-x-2">
            <Key className="w-6 h-6 text-cosmic-400" />
            <span>Join Session via Invitation</span>
          </h2>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4">
            <input
              type="text"
              placeholder="Paste your invitation link here..."
              aria-label="Invitation link"
              value={inviteToken}
              onChange={(e) => setInviteToken(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleJoinSession()}
              className="flex-1 input"
              disabled={isJoining}
            />
            <button
              onClick={handleJoinSession}
              disabled={isJoining || !inviteToken.trim()}
              className="btn btn-primary shrink-0 flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              <Key className="w-5 h-5" />
              <span>{isJoining ? 'Joining...' : 'Join Session'}</span>
            </button>
          </div>
          <p className="text-sm text-white/60 mt-2">
            Paste the link someone sent you, or just the code at its end
          </p>
        </div>

        {/* Sessions Section */}
        <div className="card card-3d mb-8 animate-slide-up" style={{ animationDelay: '0.2s' }}>
          <div className="flex flex-wrap justify-between items-center gap-3 mb-4">
            <h2 className="text-xl font-display font-semibold text-white flex items-center space-x-2">
              <Users className="w-6 h-6 text-cosmic-400" />
              <span>My Sessions</span>
            </h2>
            <button
              onClick={() => setShowCreateSession(!showCreateSession)}
              className="btn btn-primary flex items-center space-x-2"
            >
              <Plus className="w-5 h-5" />
              <span>New Session</span>
            </button>
          </div>

          {showCreateSession && (
            <div className="mb-6 p-4 bg-white/5 rounded-lg border border-white/10 animate-slide-down">
              <h3 className="font-display font-medium text-white mb-3">Create New Session</h3>
              <div className="space-y-3">
                <input
                  type="text"
                  placeholder="Session name"
                  aria-label="Session name"
                  maxLength={100}
                  value={sessionName}
                  onChange={(e) => setSessionName(e.target.value)}
                  className="input"
                />
                {files.length === 0 && (
                  <p className="text-sm text-white/70">Upload a 3D model first, then pick it here.</p>
                )}
                <select
                  aria-label="3D model"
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
                <div className="flex space-x-2">
                  <button onClick={handleCreateSession} disabled={isCreating} className="btn btn-primary">
                    {isCreating ? 'Creating...' : 'Create Session'}
                  </button>
                  <button onClick={() => setShowCreateSession(false)} className="btn btn-secondary">
                    Cancel
                  </button>
                </div>
              </div>
            </div>
          )}

          {sessions.length === 0 && !loadError ? (
            <p className="text-white/50 text-center py-8">No sessions yet. Create one to get started!</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {sessions.map((session, index) => (
                <div
                  key={session._id}
                  className="p-4 bg-white/5 backdrop-blur-md border border-white/10 rounded-lg hover:border-cosmic-500/50 hover:shadow-cosmic transition-all transform hover:scale-105 animate-scale-in"
                  style={{ animationDelay: `${Math.min(index, 6) * 0.1}s` }}
                >
                  <Link to={`/session/${session._id}`} className="block mb-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="min-w-0 truncate font-display font-semibold text-white" title={session.name}>{session.name}</h3>
                      {isSessionOwner(session) && (
                        <span className="shrink-0 text-xs bg-cosmic-500/30 text-cosmic-300 px-2 py-1 rounded border border-cosmic-500/50">Owner</span>
                      )}
                    </div>
                    <div className="space-y-1 text-sm text-white/70">
                      <div className="flex items-center space-x-2">
                        <Users className="w-4 h-4 text-cosmic-400" />
                        <span>{session.participants?.length || 0} participants</span>
                      </div>
                      <div className="flex items-center space-x-2">
                        <Calendar className="w-4 h-4 text-cosmic-400" />
                        <span>{formatDate(session.createdAt)}</span>
                      </div>
                    </div>
                  </Link>
                  {/* Only the owner can invite people or delete the session */}
                  {isSessionOwner(session) && (
                  <div className="flex space-x-2">
                    <button
                      onClick={() => handleGenerateInvite(session._id)}
                      disabled={!!generatingInvite}
                      className="flex-1 mt-2 px-3 py-2 bg-cosmic-500/20 text-cosmic-300 rounded-lg hover:bg-cosmic-500/30 transition-all flex items-center justify-center space-x-2 text-sm disabled:opacity-50 disabled:cursor-not-allowed border border-cosmic-500/30"
                    >
                      {copiedInvite === session._id ? (
                        <>
                          <Check className="w-4 h-4" />
                          <span>Copied!</span>
                        </>
                      ) : generatingInvite === session._id ? (
                        <>
                          <div className="w-4 h-4 border-2 border-cosmic-400 border-t-transparent rounded-full animate-spin"></div>
                          <span>Generating...</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-4 h-4" />
                          <span>Invite</span>
                        </>
                      )}
                    </button>
                      <button
                        onClick={() => handleDeleteSession(session._id, session.name)}
                        aria-label={`Delete session ${session.name}`}
                        className="mt-2 px-3 py-2 bg-red-500/20 text-red-300 rounded-lg hover:bg-red-500/30 transition-all flex items-center justify-center space-x-2 text-sm border border-red-500/30"
                        title="Delete session"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                  </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Files Section */}
        <div className="card card-3d animate-slide-up" style={{ animationDelay: '0.3s' }}>
          <h2 className="text-xl font-display font-semibold text-white mb-4 flex items-center space-x-2">
            <Folder className="w-6 h-6 text-cosmic-400" />
            <span>My Files</span>
          </h2>
          {files.length === 0 && !loadError ? (
            <p className="text-white/50 text-center py-8">No files uploaded yet</p>
          ) : (
            <div className="space-y-2">
              {files.map((file, index) => (
                <div
                  key={file._id}
                  className="flex items-center justify-between p-3 bg-white/5 border border-white/10 rounded-lg hover:bg-white/10 hover:border-cosmic-500/50 transition-all animate-fade-in"
                  style={{ animationDelay: `${Math.min(index, 10) * 0.05}s` }}
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <div className="relative shrink-0">
                      <Folder className="w-8 h-8 text-cosmic-400" />
                      <div className="absolute inset-0 blur-lg bg-cosmic-500 opacity-30"></div>
                    </div>
                    <div className="min-w-0">
                      <p className="font-medium text-white truncate" title={file.originalName}>{file.originalName}</p>
                      <p className="text-sm text-white/60">
                        {formatFileSize(file.size)} • {formatDate(file.createdAt)}
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteFile(file._id)}
                    title="Delete file"
                    aria-label={`Delete file ${file.originalName}`}
                    className="shrink-0 p-2 text-red-400 hover:bg-red-500/20 rounded-lg transition-all border border-transparent hover:border-red-500/30"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default Dashboard;
