import { useState, useEffect } from 'react';
import { FileText, Plus, Edit2, Trash2, Save, X } from 'lucide-react';
import { getErrorMessage, sessionAPI } from '../utils/api';
import { demoUser } from '../utils/demoData';
import useAuthStore from '../store/authStore';
import toast from 'react-hot-toast';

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
      toast.error('Please enter note content');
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
      toast.success('Note added successfully');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to add note'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateNote = async (noteId) => {
    if (!editContent.trim()) {
      toast.error('Note content cannot be empty');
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
      toast.success('Note updated successfully');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to update note'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteNote = async (noteId) => {
    if (!confirm('Are you sure you want to delete this note?')) return;

    try {
      if (!isDemo) await sessionAPI.deleteNote(sessionId, noteId);
      setNotes((prev) => prev.filter(note => note._id !== noteId));
      toast.success('Note deleted successfully');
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

  if (isLoading) {
    return (
      <div className="p-4">
        <div className="animate-pulse space-y-3">
          <div className="h-20 bg-gray-700 rounded"></div>
          <div className="h-20 bg-gray-700 rounded"></div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col flex-1 min-h-0">
      {/* Header */}
      <div className="p-4 border-b border-gray-700 flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <FileText className="w-5 h-5 text-primary-500" />
          <h3 className="font-semibold text-white">Session Notes</h3>
          <span className="text-sm text-gray-400">({notes.length})</span>
        </div>
        {!showAddNote && (
          <button
            onClick={() => setShowAddNote(true)}
            className="p-2 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors"
            title="Add note"
          >
            <Plus className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Notes List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {/* Add Note Form */}
        {showAddNote && (
          <div className="bg-gray-800 rounded-lg p-4 border border-primary-500">
            <textarea
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Write your note here..."
              aria-label="New note"
              maxLength={MAX_NOTE_LENGTH}
              className="w-full bg-gray-700 text-white px-3 py-2 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
              rows={4}
              autoFocus
            />
            <div className="mt-2 flex justify-end space-x-2">
              <button
                onClick={() => {
                  setShowAddNote(false);
                  setNewNote('');
                }}
                className="px-3 py-1.5 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors flex items-center space-x-1"
              >
                <X className="w-4 h-4" />
                <span>Cancel</span>
              </button>
              <button
                onClick={handleAddNote}
                disabled={isSaving}
                className="disabled:opacity-50 px-3 py-1.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors flex items-center space-x-1"
              >
                <Save className="w-4 h-4" />
                <span>Save</span>
              </button>
            </div>
          </div>
        )}

        {/* Notes */}
        {notes.length === 0 && !showAddNote ? (
          <div className="text-center py-8 text-gray-400">
            <FileText className="w-12 h-12 mx-auto mb-2 opacity-50" />
            <p>No notes yet</p>
            <p className="text-sm">Click + to add your first note</p>
          </div>
        ) : (
          notes.map((note) => (
            <div
              key={note._id}
              className="bg-gray-800 rounded-lg p-4 border border-gray-700 hover:border-gray-600 transition-colors"
            >
              {editingNote === note._id ? (
                <>
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    aria-label="Edit note"
                    maxLength={MAX_NOTE_LENGTH}
                    className="w-full bg-gray-700 text-white px-3 py-2 rounded-lg resize-none focus:outline-none focus:ring-2 focus:ring-primary-500"
                    rows={4}
                  />
                  <div className="mt-2 flex justify-end space-x-2">
                    <button
                      onClick={cancelEditing}
                      className="px-3 py-1.5 bg-gray-700 text-white rounded-lg hover:bg-gray-600 transition-colors flex items-center space-x-1"
                    >
                      <X className="w-4 h-4" />
                      <span>Cancel</span>
                    </button>
                    <button
                      onClick={() => handleUpdateNote(note._id)}
                      disabled={isSaving}
                      className="disabled:opacity-50 px-3 py-1.5 bg-primary-600 text-white rounded-lg hover:bg-primary-700 transition-colors flex items-center space-x-1"
                    >
                      <Save className="w-4 h-4" />
                      <span>Save</span>
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-start justify-between mb-2">
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-white">
                        {note.userId?.name || 'Unknown User'}
                      </p>
                      <p className="text-xs text-gray-400">
                        {formatDate(note.updatedAt || note.createdAt)}
                      </p>
                    </div>
                    <div className="flex space-x-1">
                      {note.userId?._id === user?._id && (
                        <button
                          onClick={() => startEditing(note)}
                          className="p-1.5 bg-gray-700 text-gray-300 rounded hover:bg-gray-600 hover:text-white transition-colors"
                          title="Edit note"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {(note.userId?._id === user?._id || isOwner) && (
                        <button
                          onClick={() => handleDeleteNote(note._id)}
                          className="p-1.5 bg-gray-700 text-red-400 rounded hover:bg-red-600 hover:text-white transition-colors"
                          title="Delete note"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-gray-200 whitespace-pre-wrap break-words">
                    {note.content}
                  </p>
                </>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};

export default SessionNotes;
