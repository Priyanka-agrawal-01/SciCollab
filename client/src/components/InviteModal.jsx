import { useState, useEffect } from 'react';
import { X, Copy, Link as LinkIcon, Check, Trash2, RefreshCw } from 'lucide-react';
import toast from 'react-hot-toast';
import { getErrorMessage, sessionAPI } from '../utils/api';
import { copyText } from '../utils/clipboard';

const EXPIRY_OPTIONS = [
  { hours: 24, label: '1 day' },
  { hours: 168, label: '7 days' },
  { hours: 720, label: '30 days' }
];

const USES_OPTIONS = [1, 5, 25, 100];

const describeUses = (count) => (count === 1 ? 'one person' : `up to ${count} people`);

// A link that can still be used
const isOpenInvite = (invite) => (
  invite.isActive !== false &&
  new Date(invite.expiresAt) > new Date() &&
  (invite.usesCount || 0) < invite.maxUses
);

const InviteModal = ({ isOpen, onClose, sessionId, sessionName }) => {
  const [copied, setCopied] = useState(false);
  const [role, setRole] = useState('viewer');
  const [maxUses, setMaxUses] = useState(1);
  const [expiresInHours, setExpiresInHours] = useState(168);
  const [invitations, setInvitations] = useState([]);
  const [currentInvite, setCurrentInvite] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    sessionAPI.getInvites(sessionId)
      .then(({ data }) => setInvitations(data.data.invitations.filter(isOpenInvite)))
      .catch((error) => toast.error(getErrorMessage(error, 'Failed to load invitations')));
  }, [isOpen, sessionId]);

  useEffect(() => {
    if (!isOpen) return;
    const closeOnEscape = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [isOpen, onClose]);

  const createInvitation = async () => {
    if (loading) return; // Prevent double-click

    try {
      setLoading(true);
      const { data } = await sessionAPI.createInvite(sessionId, { role, expiresInHours, maxUses });
      const invitation = data.data.invitation;
      setCurrentInvite(invitation);
      setInvitations((prev) => [invitation, ...prev]);
      toast.success('Invitation link created');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to create invitation'));
    } finally {
      setLoading(false);
    }
  };

  const handleCopyLink = async (inviteUrl) => {
    if (!(await copyText(inviteUrl))) {
      toast.error("Your browser didn't allow copying. Select the link and copy it.");
      return;
    }
    setCopied(true);
    toast.success('Link copied to clipboard!');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleRevokeInvitation = async (invitationId) => {
    if (!confirm('Stop this link from working? People who already joined keep their access.')) return;

    try {
      await sessionAPI.revokeInvite(invitationId);
      setInvitations((prev) => prev.filter((invite) => invite._id !== invitationId));
      setCurrentInvite((prev) => (prev?._id === invitationId ? null : prev));
      toast.success('Invitation revoked');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to revoke invitation'));
    }
  };

  if (!isOpen) return null;

  // The share buttons use the most recently created invitation link
  const shareUrl = currentInvite?.inviteUrl;

  return (
    <div
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* text-gray-900 overrides the global text-white so form fields stay readable */}
      <div role="dialog" aria-modal="true" aria-label="Invite Collaborators" className="bg-white text-gray-900 rounded-lg shadow-xl max-w-md w-full max-h-full flex flex-col">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 px-4 py-4 sm:px-6 sm:py-5 border-b border-gray-200 shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg sm:text-xl font-bold text-gray-900">Invite Collaborators</h2>
            <p className="text-sm text-gray-600 mt-1 truncate">{sessionName}</p>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="shrink-0 p-1 -m-1 text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        {/* Content (scrolls when the viewport is short) */}
        <div className="p-4 sm:p-6 space-y-5 sm:space-y-6 overflow-y-auto overscroll-contain min-h-0">
          {/* New invitation link */}
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-3">
              <label className="block text-sm font-medium text-gray-700">
                <span className="block mb-1">Role</span>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  <option value="viewer">Viewer</option>
                  <option value="editor">Editor</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-gray-700">
                <span className="block mb-1">People</span>
                <select
                  value={maxUses}
                  onChange={(e) => setMaxUses(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {USES_OPTIONS.map((count) => (
                    <option key={count} value={count}>{count === 1 ? '1 person' : `Up to ${count}`}</option>
                  ))}
                </select>
              </label>
              <label className="block text-sm font-medium text-gray-700">
                <span className="block mb-1">Expires in</span>
                <select
                  value={expiresInHours}
                  onChange={(e) => setExpiresInHours(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
                >
                  {EXPIRY_OPTIONS.map(({ hours, label }) => (
                    <option key={hours} value={hours}>{label}</option>
                  ))}
                </select>
              </label>
            </div>
            <p className="text-xs text-gray-500 mb-3">
              Viewers can look around, chat, annotate and draw. Editors can also move the model and add shapes.
            </p>
            <button
              onClick={createInvitation}
              disabled={loading}
              className="w-full px-4 py-3 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Generating...</span>
                </>
              ) : (
                <>
                  <LinkIcon className="w-4 h-4" />
                  <span>Create Invitation Link</span>
                </>
              )}
            </button>
          </div>

          {/* Current/Latest Invitation */}
          {currentInvite && (
            <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
              <p className="text-sm font-medium text-green-900 mb-2">Latest Invitation Created!</p>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={currentInvite.inviteUrl}
                  readOnly
                  aria-label="Invitation link"
                  onFocus={(e) => e.target.select()}
                  className="w-full sm:flex-1 min-w-0 px-3 py-2 border border-green-300 rounded-lg bg-white text-gray-700 text-sm"
                />
                <button
                  onClick={() => handleCopyLink(currentInvite.inviteUrl)}
                  className="shrink-0 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors flex items-center justify-center space-x-2"
                >
                  {copied ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-4 h-4" />
                      <span>Copy</span>
                    </>
                  )}
                </button>
              </div>
              <p className="text-xs text-green-600 mt-2">
                Works for {describeUses(currentInvite.maxUses)} until {new Date(currentInvite.expiresAt).toLocaleDateString()} • Role: {currentInvite.role}
              </p>
            </div>
          )}

          {/* Send the link */}
          <div className="pt-4 border-t border-gray-200">
            <p className="text-sm font-medium text-gray-700 mb-3">Send the link</p>
            {!shareUrl && (
              <p className="text-xs text-gray-500 mb-3">
                Create an invitation link first to share it.
              </p>
            )}
            <div className="space-y-2">
              <button
                onClick={() => {
                  const message = `Join my 3D collaboration session: ${sessionName}\n${shareUrl}`;
                  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(message)}`;
                  window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
                }}
                disabled={!shareUrl}
                className="w-full px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Share via WhatsApp
              </button>
              <button
                onClick={() => {
                  const subject = encodeURIComponent(`Join my 3D collaboration session: ${sessionName}`);
                  const body = encodeURIComponent(`I'd like to invite you to collaborate on a 3D model.\n\nSession: ${sessionName}\nJoin here: ${shareUrl}`);
                  window.location.href = `mailto:?subject=${subject}&body=${body}`;
                }}
                disabled={!shareUrl}
                className="w-full px-4 py-2 bg-gray-600 text-white rounded-lg hover:bg-gray-700 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Share via Email
              </button>
            </div>
          </div>

          {/* Links that still work */}
          {invitations.length > 0 && (
            <div className="pt-4 border-t border-gray-200">
              <p className="text-sm font-medium text-gray-700 mb-3">Active links ({invitations.length})</p>
              <ul className="space-y-2">
                {invitations.map((invite) => (
                  <li key={invite._id} className="flex items-center justify-between gap-3 px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium text-gray-900 capitalize">{invite.role}</p>
                      <p className="text-xs text-gray-600">
                        {invite.usesCount || 0} of {invite.maxUses} used • until {new Date(invite.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      onClick={() => handleRevokeInvitation(invite._id)}
                      className="shrink-0 p-2 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                      title="Revoke link"
                      aria-label={`Revoke ${invite.role} link`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 sm:px-6 sm:py-4 bg-gray-50 rounded-b-lg border-t border-gray-200 shrink-0">
          <p className="text-xs text-gray-600">
            <strong>Note:</strong> Collaborators will need to create an account or log in to join the session.
          </p>
        </div>
      </div>
    </div>
  );
};

export default InviteModal;
