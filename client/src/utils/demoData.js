// Sample sessions for the public demo. They run entirely in the browser: no account, no server, nothing saved.
// Keep this file free of three.js imports; the models are built in demoModels.js.

export const isDemoSession = (sessionId) => typeof sessionId === 'string' && sessionId.startsWith('demo-');

export const demoUser = { _id: 'demo-you', name: 'You' };
const maya = { _id: 'demo-maya', name: 'Maya (sample)' };
const arjun = { _id: 'demo-arjun', name: 'Arjun (sample)' };

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60 * 1000).toISOString();

const createSession = ({ id, name, summary, people, annotations, chat, notes }) => ({
  _id: id,
  name,
  summary,
  owner: demoUser,
  participants: [
    { userId: demoUser, role: 'owner' },
    ...people.map(([user, role]) => ({ userId: user, role }))
  ],
  shapes: [],
  drawings: [],
  annotations: annotations.map(([user, coords, color, text], i) => ({
    _id: `${id}-annotation-${i}`, userId: user, coords, color, text, createdAt: minutesAgo(50 - i * 5)
  })),
  chat: chat.map(([user, message], i) => ({
    messageId: `${id}-chat-${i}`, userId: user._id, user, message, timestamp: minutesAgo(40 - i * 4)
  })),
  notes: notes.map(([user, content], i) => ({
    _id: `${id}-note-${i}`, userId: user, content, createdAt: minutesAgo(30), updatedAt: minutesAgo(30)
  }))
});

export const demoSessions = [
  createSession({
    id: 'demo-c60',
    name: 'Carbon-60 molecule',
    summary: '60 atoms and 90 bonds in a football-shaped cage',
    people: [[maya, 'editor'], [arjun, 'viewer']],
    annotations: [
      [maya, { x: 0, y: 0.552, z: 2.682 }, '#ef4444', 'One of 60 carbon atoms. Each one bonds to three neighbours.'],
      [arjun, { x: 0, y: -0.552, z: -2.682 }, '#10b981', 'The cage has 12 pentagons and 20 hexagons.']
    ],
    chat: [
      [maya, 'I marked one of the atoms. Try the distance tool between two neighbours.'],
      [arjun, 'Nice, all the bonds come out the same length in this model.']
    ],
    notes: [[maya, 'Things to try:\n- Measure a bond\n- Add a sphere inside the cage\n- Lower the opacity in Materials']]
  }),
  createSession({
    id: 'demo-dna',
    name: 'DNA double helix',
    summary: 'Two strands joined by coloured base pairs',
    people: [[arjun, 'editor']],
    annotations: [
      [arjun, { x: 1, y: 0, z: 0 }, '#f59e0b', 'The strand makes a full turn about every 10 base pairs.']
    ],
    chat: [[arjun, 'Colours show the base pairs: A with T, and G with C.']],
    notes: [[arjun, 'Simplified model: spheres are the backbone, rods are the base pairs.']]
  }),
  createSession({
    id: 'demo-waves',
    name: 'Wave interference surface',
    summary: 'Two ripple sources, coloured by height',
    people: [[maya, 'viewer']],
    annotations: [
      [maya, { x: 0, y: 0.62, z: 0 }, '#ef4444', 'Halfway between the sources, both waves arrive in step.']
    ],
    chat: [[maya, 'Look along the middle line: the peaks add up there.']],
    notes: []
  })
];

export const getDemoSession = (sessionId) => demoSessions.find((session) => session._id === sessionId);
