import Avatar from './Avatar';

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
    <ul className="flex-1 space-y-4 overflow-y-auto p-4">
      {people.map((person) => (
        <li key={person.id} className="flex items-center gap-3">
          <Avatar id={person.id} name={person.name} className={`h-10 w-10 text-sm ${person.isOnline ? '' : 'opacity-40'}`} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium">
              {person.name}{person.id === currentUserId && person.name !== 'You' ? ' (you)' : ''}
            </p>
            <p className={`text-sm ${person.isOnline ? 'text-good' : 'text-muted'}`}>{person.isOnline ? 'Online' : 'Offline'}</p>
          </div>
          <span className="shrink-0 text-sm text-muted">{ROLE_LABELS[person.role] || person.role}</span>
        </li>
      ))}
    </ul>
  );
};

export default ParticipantsPanel;
