import { useState, useEffect } from 'react';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import { getErrorMessage, sessionAPI } from '../utils/api';
import { demoUser } from '../utils/demoData';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';
import PageLoader from './PageLoader';

const MAX_NOTE_LENGTH = 5000;

/**
 * Shared notes of a session. With `demoNotes` they are only kept in this component.
 */
const SessionNotes = ({ sessionId, isOwner = false, demoNotes }) => {
  const isDemo = !!demoNotes;
  const signedInUser = useAuthStore((state) => state.user);
  const user = isDemo ? demoUser : signedInUser;
  const [notes, setNotes] = useState(demoNotes || []);
  const [isLoading, setIsLoading] = useState(!isDemo);
  const [isSaving, setIsSaving] = useState(false);
  const [newNote, setNewNote] = useState('');
  const [editingNote, setEditingNote] = useState(null);
  const [editContent, setEditContent] = useState('');
  const [showAddNote, setShowAddNote] = useState(false);

  useEffect(() => {
    if (isDemo) return;
    setIsLoading(true);
    sessionAPI.getNotes(sessionId)
      .then(({ data }) => setNotes(data.data.notes || []))
      .catch((error) => toast.error(getErrorMessage(error, 'Failed to load notes')))
      .finally(() => setIsLoading(false));
  }, [sessionId, isDemo]);

  const handleAddNote = async () => {
    if (!newNote.trim()) {
      toast.error('Write something first');
      return;
    }

    try {
      setIsSaving(true);
      const note = isDemo
        ? { _id: `demo-note-${Date.now()}`, userId: user, content: newNote.trim(), updatedAt: new Date() }
        : (await sessionAPI.addNote(sessionId, newNote)).data.data.note;
      setNotes((prev) => [...prev, note]);
      setNewNote('');
      setShowAddNote(false);
      toast.success('Note added');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to add note'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateNote = async (noteId) => {
    if (!editContent.trim()) {
      toast.error('A note cannot be empty');
      return;
    }

    try {
      setIsSaving(true);
      if (!isDemo) await sessionAPI.updateNote(sessionId, noteId, editContent);
      setNotes((prev) => prev.map(note => 
        note._id === noteId 
          ? { ...note, content: editContent.trim(), updatedAt: new Date() }
          : note
      ));
      setEditingNote(null);
      setEditContent('');
      toast.success('Note saved');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to update note'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteNote = async (noteId) => {
    if (!confirm('Delete this note?')) return;

    try {
      if (!isDemo) await sessionAPI.deleteNote(sessionId, noteId);
      setNotes((prev) => prev.filter(note => note._id !== noteId));
      toast.success('Note deleted');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete note'));
    }
  };

  const startEditing = (note) => {
    setEditingNote(note._id);
    setEditContent(note.content);
  };

  const cancelEditing = () => {
    setEditingNote(null);
    setEditContent('');
  };

  const formatDate = (date) => {
    return new Date(date).toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  if (isLoading) return <PageLoader label="Loading notes..." className="flex-1 text-sm" />;

  // The same form is used for a new note and for editing one
  const renderForm = ({ value, onChange, onSave, onCancel, label }) => (
    <div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="Write your note here"
        aria-label={label}
        maxLength={MAX_NOTE_LENGTH}
        className="input resize-none text-sm"
        rows={5}
        autoFocus
      />
      <div className="mt-2 flex gap-2">
        <button onClick={onSave} disabled={isSaving} className="btn btn-primary text-sm">Save</button>
        <button onClick={onCancel} className="btn btn-secondary text-sm">Cancel</button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        {showAddNote
          ? renderForm({
              value: newNote,
              onChange: setNewNote,
              onSave: handleAddNote,
              onCancel: () => { setShowAddNote(false); setNewNote(''); },
              label: 'New note'
            })
          : (
            <button onClick={() => setShowAddNote(true)} className="btn w-full bg-field text-sm hover:bg-line" title="Add note">
              <Plus className="h-4 w-4" />
              Add a note
            </button>
          )}

        {notes.length === 0 && !showAddNote && (
          <p className="py-8 text-center text-sm text-muted">
            <FileText className="mx-auto mb-3 h-7 w-7" />
            No notes yet. Notes are shared with everyone in the session.
          </p>
        )}

        {notes.map((note) => (editingNote === note._id ? (
          <div key={note._id}>
            {renderForm({
              value: editContent,
              onChange: setEditContent,
              onSave: () => handleUpdateNote(note._id),
              onCancel: cancelEditing,
              label: 'Edit note'
            })}
          </div>
        ) : (
          <article key={note._id} className="border-t border-line pt-4 text-sm">
            <div className="mb-1 flex items-start gap-1">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{note.userId?.name || 'Unknown'}</p>
                <p className="text-xs text-muted">{formatDate(note.updatedAt || note.createdAt)}</p>
              </div>
              {note.userId?._id === user?._id && (
                <button onClick={() => startEditing(note)} className="btn-icon -mt-2 text-muted enabled:hover:text-ink" title="Edit note" aria-label="Edit note">
                  <Pencil className="h-4 w-4" />
                </button>
              )}
              {(note.userId?._id === user?._id || isOwner) && (
                <button onClick={() => handleDeleteNote(note._id)} className="btn-icon -mr-2 -mt-2 text-muted enabled:hover:text-danger" title="Delete note" aria-label="Delete note">
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            <p className="whitespace-pre-wrap break-words">{note.content}</p>
          </article>
        )))}
      </div>
    </div>
  );
};

export default SessionNotes;
