import { useState, useEffect } from 'react';
import { Check, Copy, Link as LinkIcon, Trash2, X } from 'lucide-react';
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
    toast.success('Link copied');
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

  const fields = [
    { label: 'Role', value: role, onChange: setRole, options: [['viewer', 'Viewer'], ['editor', 'Editor']] },
    {
      label: 'People',
      value: maxUses,
      onChange: (value) => setMaxUses(Number(value)),
      options: USES_OPTIONS.map((count) => [count, count === 1 ? '1 person' : `Up to ${count}`])
    },
    {
      label: 'Works for',
      value: expiresInHours,
      onChange: (value) => setExpiresInHours(Number(value)),
      options: EXPIRY_OPTIONS.map(({ hours, label }) => [hours, label])
    }
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-ink/50 sm:items-center sm:p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Invite collaborators"
        className="flex max-h-[94%] w-full max-w-md flex-col rounded-t-panel bg-white sm:max-h-full sm:rounded-panel"
      >
        <div className="flex shrink-0 items-start justify-between gap-4 px-5 pb-3 pt-5 sm:px-6">
          <div className="min-w-0">
            <h2 className="text-2xl">Invite people</h2>
            <p className="truncate text-sm text-muted">{sessionName}</p>
          </div>
          <button onClick={onClose} aria-label="Close" title="Close" className="btn-icon -mr-2 -mt-1">
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content (scrolls when the viewport is short) */}
        <div className="min-h-0 space-y-6 overflow-y-auto overscroll-contain px-5 pb-6 pt-1 sm:px-6">
          <div>
            <div className="mb-3 grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
              {fields.map(({ label, value, onChange, options }) => (
                <label key={label}>
                  <span className="label">{label}</span>
                  <select value={value} onChange={(e) => onChange(e.target.value)} className="input px-2.5">
                    {options.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
                  </select>
                </label>
              ))}
            </div>
            <p className="mb-4 text-sm text-muted">
              Viewers can look around, chat, annotate and draw. Editors can also move the model and add shapes.
              Everyone needs an account to join.
            </p>
            <button onClick={createInvitation} disabled={loading} className="btn btn-primary w-full">
              {loading ? <span className="spinner h-4 w-4"></span> : <LinkIcon className="h-4 w-4" />}
              {loading ? 'Creating link...' : 'Create invitation link'}
            </button>
          </div>

          {currentInvite && (
            <div className="rounded-2xl bg-good-soft p-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={currentInvite.inviteUrl}
                  readOnly
                  aria-label="Invitation link"
                  onFocus={(e) => e.target.select()}
                  className="input bg-white text-sm sm:flex-1"
                />
                <button onClick={() => handleCopyLink(currentInvite.inviteUrl)} className="btn btn-primary shrink-0">
                  {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <p className="mt-2.5 text-sm text-good">
                Works for {describeUses(currentInvite.maxUses)} until {new Date(currentInvite.expiresAt).toLocaleDateString()}, as {currentInvite.role}.
              </p>
            </div>
          )}

          <div>
            <h3 className="mb-1 text-base">Send the link</h3>
            {!shareUrl && <p className="mb-3 text-sm text-muted">Create an invitation link first.</p>}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                onClick={() => {
                  const message = `Join my 3D collaboration session: ${sessionName}\n${shareUrl}`;
                  window.open(`https://wa.me/?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
                }}
                disabled={!shareUrl}
                className="btn btn-secondary"
              >
                WhatsApp
              </button>
              <button
                onClick={() => {
                  const subject = encodeURIComponent(`Join my 3D collaboration session: ${sessionName}`);
                  const body = encodeURIComponent(`I'd like to invite you to collaborate on a 3D model.\n\nSession: ${sessionName}\nJoin here: ${shareUrl}`);
                  window.location.href = `mailto:?subject=${subject}&body=${body}`;
                }}
                disabled={!shareUrl}
                className="btn btn-secondary"
              >
                Email
              </button>
            </div>
          </div>

          {/* Links that still work */}
          {invitations.length > 0 && (
            <div>
              <h3 className="mb-1 text-base">Active links</h3>
              <ul className="divide-y divide-line">
                {invitations.map((invite) => (
                  <li key={invite._id} className="flex items-center justify-between gap-3 py-1.5">
                    <div className="min-w-0 text-sm">
                      <p className="font-medium capitalize">{invite.role}</p>
                      <p className="text-muted">
                        {invite.usesCount || 0} of {invite.maxUses} used, until {new Date(invite.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      onClick={() => handleRevokeInvitation(invite._id)}
                      className="btn-icon -mr-2 text-danger enabled:hover:bg-danger-soft"
                      title="Revoke link"
                      aria-label={`Revoke ${invite.role} link`}
                    >
                      <Trash2 className="h-5 w-5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default InviteModal;
