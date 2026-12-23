const ROLE_LABELS = { owner: 'Owner', editor: 'Editor', viewer: 'Viewer' };

/**
 * Everyone in the session with their role; people who have it open right now come first
 */
const ParticipantsPanel = ({ participants = [], activeUsers = [], currentUserId }) => {
  const people = participants
    .filter(({ userId }) => userId?._id)
    .map(({ userId, role }) => ({
      id: userId._id,
      name: userId.name,
      role,
      isOnline: activeUsers.includes(userId._id)
    }))
    .sort((a, b) => Number(b.isOnline) - Number(a.isOnline) || a.name.localeCompare(b.name));

  return (
    <ul className="flex-1 overflow-y-auto p-4 space-y-2">
      {people.map((person) => (
        <li key={person.id} className="flex items-center gap-3 bg-dark-surface-secondary/50 rounded-lg px-3 py-2.5">
          <span className="relative shrink-0 w-8 h-8 rounded-full bg-cosmic-600/40 text-white text-sm font-semibold flex items-center justify-center">
            {person.name.charAt(0).toUpperCase()}
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-dark-surface-primary ${
                person.isOnline ? 'bg-green-500' : 'bg-gray-500'
              }`}
            ></span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-dark-text-primary truncate">
              {person.name}{person.id === currentUserId && person.name !== 'You' ? ' (you)' : ''}
            </p>
            <p className="text-xs text-dark-text-tertiary">{person.isOnline ? 'Online' : 'Offline'}</p>
          </div>
          <span className="shrink-0 text-xs text-dark-text-secondary px-2 py-1 rounded bg-dark-surface-tertiary">
            {ROLE_LABELS[person.role] || person.role}
          </span>
        </li>
      ))}
    </ul>
  );
};

export default ParticipantsPanel;
