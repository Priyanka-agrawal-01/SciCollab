import { io as connectClient } from 'socket.io-client';
import { as, connect, createInvite, createSession, createUser, disconnect, server } from './helpers.js';

let owner, friend;
const clients = [];

beforeAll(async () => {
  await connect();
  if (!server.listening) await new Promise(resolve => server.once('listening', resolve));
  [owner, friend] = await Promise.all([createUser('Owner'), createUser('Friend')]);
});
afterEach(() => { clients.splice(0).forEach(client => client.close()); });
afterAll(disconnect);

const next = (client, event) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`No "${event}" event`)), 3000);
  client.once(event, (data) => { clearTimeout(timer); resolve(data); });
});

const never = (client, event, ms = 300) => new Promise((resolve, reject) => {
  const fail = () => reject(new Error(`Unexpected "${event}" event`));
  client.once(event, fail);
  setTimeout(() => { client.off(event, fail); resolve(); }, ms);
});

const open = async (user) => {
  const client = connectClient(`http://localhost:${server.address().port}`, {
    auth: { token: user.token }, transports: ['websocket'], forceNew: true
  });
  clients.push(client);
  await next(client, 'connect');
  return client;
};

const join = async (user, session) => {
  const client = await open(user);
  const joined = next(client, 'sessionJoined');
  client.emit('joinSession', { sessionId: session._id });
  return { client, joined: await joined };
};

const camera = { position: { x: 1, y: 2, z: 3 }, target: { x: 0, y: 0, z: 0 } };

it('refuses connections without a valid login', async () => {
  const client = connectClient(`http://localhost:${server.address().port}`, {
    auth: { token: 'nope' }, transports: ['websocket'], forceNew: true, reconnection: false
  });
  clients.push(client);
  expect((await next(client, 'connect_error')).message).toBe('Authentication error');
});

it('counts a person as active until their last tab closes', async () => {
  const session = await createSession(owner);
  const { client: ownerTab } = await join(owner, session);

  const arrived = next(ownerTab, 'userJoined');
  const { client: tab1, joined } = await join(friend, session);
  expect((await arrived).user).toEqual({ _id: friend.id, name: 'Friend' }); // no email address
  expect(joined.activeUsers.sort()).toEqual([owner.id, friend.id].sort());

  const quiet = never(ownerTab, 'userJoined');
  const { client: tab2 } = await join(friend, session);
  await quiet;

  const stillHere = never(ownerTab, 'userLeft');
  tab1.close();
  await stillHere;

  const left = next(ownerTab, 'userLeft');
  tab2.close();
  expect((await left).userId).toBe(friend.id);
});

it('relays chat text only', async () => {
  const session = await createSession(owner);
  const { client: a } = await join(owner, session);
  const { client: b } = await join(friend, session);

  const quiet = never(b, 'chatMessage');
  a.emit('chatMessage', { sessionId: session._id, message: { html: 'not text' } });
  a.emit('chatMessage', { sessionId: session._id, message: '   ' });
  await quiet;

  const received = next(b, 'chatMessage');
  a.emit('chatMessage', { sessionId: session._id, message: ' hello ' });
  expect((await received).message).toBe('hello');
});

it('relays valid camera positions and drops malformed ones', async () => {
  const session = await createSession(owner);
  const { client: a } = await join(owner, session);
  const { client: b } = await join(friend, session);

  const quiet = never(b, 'cameraMove');
  a.emit('cameraMove', { sessionId: session._id, camera: { position: null } });
  await quiet;

  const received = next(b, 'cameraMove');
  a.emit('cameraMove', { sessionId: session._id, camera });
  expect((await received).camera).toEqual(camera);
});

it('saves the view for editors only', async () => {
  const session = await createSession(owner);
  const { client: ownerTab } = await join(owner, session);
  const { client: viewerTab } = await join(friend, session);

  const refused = next(viewerTab, 'error');
  viewerTab.emit('sessionSave', { sessionId: session._id, cameraState: camera });
  expect((await refused).message).toMatch(/owner and editors/);

  const saved = next(ownerTab, 'sessionSaved');
  ownerTab.emit('sessionSave', { sessionId: session._id, cameraState: camera });
  await saved;
  const { body } = await as(owner).get(`/api/sessions/${session._id}`);
  expect(body.data.session.cameraState.position).toEqual(camera.position);
});

it('lets editors but not viewers change shapes', async () => {
  const session = await createSession(owner);
  const shape = { id: 'shape-1', type: 'box', name: 'Cube 1', params: { width: 1, height: 1, depth: 1 }, color: '#3b82f6' };
  const { client: ownerTab } = await join(owner, session);
  const { client: viewerTab } = await join(friend, session);

  const refused = next(viewerTab, 'error');
  viewerTab.emit('shapeAdd', { sessionId: session._id, shape });
  expect((await refused).message).toMatch(/owner and editors/);

  const invite = await createInvite(owner, session, { role: 'editor' });
  await as(friend).post(`/api/sessions/join/${invite.token}`).expect(200);
  const { client: editorTab } = await join(friend, session);
  const added = next(ownerTab, 'shapeAdded');
  editorTab.emit('shapeAdd', { sessionId: session._id, shape });
  expect((await added).shape.name).toBe('Cube 1');
});

it('tells everyone when an annotation or the session is deleted', async () => {
  const session = await createSession(owner);
  const { client: viewerTab } = await join(friend, session);
  const { client: ownerTab } = await join(owner, session);

  const created = next(viewerTab, 'annotationCreated');
  ownerTab.emit('annotationAdd', { sessionId: session._id, coords: { x: 0, y: 0, z: 0 }, text: 'Look here' });
  const { annotation } = await created;

  const deleted = next(viewerTab, 'annotationDeleted');
  await as(owner).delete(`/api/annotations/${annotation._id}`).expect(200);
  expect((await deleted).annotationId).toBe(annotation._id);

  const closed = next(viewerTab, 'sessionDeleted');
  await as(owner).delete(`/api/sessions/${session._id}`).expect(200);
  expect((await closed).sessionId).toBe(session._id);
});

it('does not accept objects in place of ids', async () => {
  await createSession(owner);
  const client = await open(friend);
  const refused = next(client, 'error');
  client.emit('joinSession', { sessionId: { $ne: null } });
  expect((await refused).message).toBe('Session not found');
});
