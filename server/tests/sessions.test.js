import mongoose from 'mongoose';
import request from 'supertest';
import Session from '../src/models/Session.js';
import { app, as, connect, createInvite, createSession, createUser, disconnect, uploadModel } from './helpers.js';

let owner, friend, stranger;

beforeAll(async () => {
  await connect();
  [owner, friend, stranger] = await Promise.all([createUser('Owner'), createUser('Friend'), createUser('Stranger')]);
});
afterAll(disconnect);

const storedFiles = () => mongoose.connection.db.collection('uploads.files').countDocuments();
const roleOf = (session, user) => session.participants.find(p => (p.userId._id || p.userId) === user.id)?.role;

describe('files', () => {
  it('keeps non-English names and streams back exactly what was uploaded', async () => {
    const content = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n';
    const file = await uploadModel(owner, 'मॉडल é.obj', content);
    expect(file.originalName).toBe('मॉडल é.obj');
    expect(file.size).toBe(content.length);

    const response = await as(owner).get(`/api/files/${file._id}/stream`).buffer(true).parse((res, done) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(response.body.toString()).toBe(content);
  });

  it('rejects unsupported, empty and oversized files without leaving data behind', async () => {
    const before = await storedFiles();
    const upload = (name, content) => as(owner).post('/api/files/upload').attach('file', content, name);

    const wrongType = await upload('notes.txt', Buffer.from('hello'));
    expect(wrongType.status).toBe(415);
    expect(wrongType.body.message).toMatch(/not supported/);

    const empty = await upload('empty.obj', Buffer.alloc(0));
    expect(empty.status).toBe(400);

    const tooBig = await upload('big.obj', Buffer.alloc(1.5 * 1024 * 1024, 'v'));
    expect(tooBig.status).toBe(413);
    expect(tooBig.body.message).toMatch(/1 MB/);

    expect(await storedFiles()).toBe(before);
  });

  it('hides files from people who are not in a session with them', async () => {
    const session = await createSession(owner);
    const url = `/api/files/${session.file._id}`;
    await as(stranger).get(`${url}/metadata`).expect(404);
    await as(stranger).get(`${url}/stream`).expect(404);
    await as(stranger).post('/api/sessions').send({ name: 'Mine now', fileId: session.file._id }).expect(404);

    await as(friend).get(`/api/sessions/${session._id}`).expect(200); // opening the link joins as viewer
    await as(friend).get(`${url}/stream`).expect(200);
  });

  it('does not delete a file that a session still uses', async () => {
    const session = await createSession(owner);
    const refused = await as(owner).delete(`/api/files/${session.file._id}`).expect(409);
    expect(refused.body.message).toMatch(/used by 1 session/);

    await as(owner).delete(`/api/sessions/${session._id}`).expect(200);
    await as(owner).delete(`/api/files/${session.file._id}`).expect(200);
  });
});

describe('joining', () => {
  it('ignores a role chosen by the person joining', async () => {
    const session = await createSession(owner);
    const response = await as(stranger).post(`/api/sessions/${session._id}/join`).send({ role: 'owner' }).expect(200);
    expect(roleOf(response.body.data.session, stranger)).toBe('viewer');
  });

  it('adds someone once when several requests arrive together', async () => {
    const session = await createSession(owner);
    await Promise.all([1, 2, 3, 4].map(() => as(friend).get(`/api/sessions/${session._id}`).expect(200)));
    const saved = await Session.findById(session._id).lean();
    expect(saved.participants.filter(p => String(p.userId) === friend.id)).toHaveLength(1);
  });

  it('lists a person once even if older data has duplicates', async () => {
    const session = await createSession(owner);
    await Session.updateOne({ _id: session._id }, {
      $push: { participants: { $each: ['viewer', 'editor', 'viewer'].map(role => ({ userId: friend.id, role })) } }
    });
    const { body } = await as(owner).get(`/api/sessions/${session._id}`).expect(200);
    expect(body.data.session.participants).toHaveLength(2);
    expect(roleOf(body.data.session, friend)).toBe('editor');
  });

  it('hides annotations from people outside the session', async () => {
    const session = await createSession(owner);
    await as(owner).post('/api/annotations')
      .send({ sessionId: session._id, coords: { x: 0, y: 0, z: 0 }, text: 'private' }).expect(201);
    await as(stranger).get(`/api/annotations/session/${session._id}`).expect(404);
    const mine = await as(owner).get(`/api/annotations/session/${session._id}`).expect(200);
    expect(mine.body.data.count).toBe(1);
  });
});

describe('invitations', () => {
  const accept = (user, invite) => as(user).post(`/api/sessions/join/${invite.token}`);

  it('links to the website the owner is using', async () => {
    const session = await createSession(owner);
    const response = await as(owner).post(`/api/sessions/${session._id}/invite`)
      .set('Origin', 'http://localhost:5199').send({}).expect(201);
    expect(response.body.data.invitation.inviteUrl).toMatch(/^http:\/\/localhost:5199\/join\/[0-9a-f]{64}$/);
  });

  it('can be reopened by the person who used it, but not by someone else', async () => {
    const session = await createSession(owner);
    const invite = await createInvite(owner, session, { role: 'editor' });
    const [first, second] = await Promise.all([accept(friend, invite), accept(friend, invite)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect((await accept(friend, invite)).body.data.role).toBe('editor');
    expect((await accept(stranger, invite)).status).toBe(400);
  });

  it('lets only one of two people use a single-use link at the same moment', async () => {
    const session = await createSession(owner);
    const invite = await createInvite(owner, session);
    const results = await Promise.all([accept(friend, invite), accept(stranger, invite)]);
    expect(results.map(r => r.status).sort()).toEqual([200, 400]);
  });

  it('upgrades a viewer, never downgrades, and is not used up by the owner', async () => {
    const session = await createSession(owner);
    await as(friend).get(`/api/sessions/${session._id}`).expect(200);
    const editorInvite = await createInvite(owner, session, { role: 'editor' });
    expect((await accept(owner, editorInvite)).body.data.role).toBe('owner');
    expect((await accept(friend, editorInvite)).body.data.role).toBe('editor');
    const viewerInvite = await createInvite(owner, session, { role: 'viewer' });
    expect((await accept(friend, viewerInvite)).body.data.role).toBe('editor');
  });

  it('supports links for several people and rejects expired or invalid ones', async () => {
    const session = await createSession(owner);
    const invite = await createInvite(owner, session, { maxUses: 2 });
    expect((await accept(friend, invite)).status).toBe(200);
    expect((await accept(stranger, invite)).status).toBe(200);
    expect((await accept(await createUser('Late'), invite)).status).toBe(400);

    const expired = await createInvite(owner, session);
    await mongoose.connection.db.collection('invitations')
      .updateOne({ token: expired.token }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await accept(await createUser('Later'), expired)).status).toBe(400);
    expect((await accept(friend, { token: 'nope' })).status).toBe(404);
  });

  it('can only be created and revoked by the owner, with sane limits', async () => {
    const session = await createSession(owner);
    await as(friend).get(`/api/sessions/${session._id}`).expect(200);
    await as(friend).post(`/api/sessions/${session._id}/invite`).send({}).expect(403);
    await as(owner).post(`/api/sessions/${session._id}/invite`).send({ role: 'owner' }).expect(400);

    const invite = await createInvite(owner, session, { maxUses: -5, expiresInHours: 1e9 });
    expect(invite.maxUses).toBe(1);
    expect(new Date(invite.expiresAt) - Date.now()).toBeLessThanOrEqual(30 * 24 * 3600 * 1000);

    await as(friend).delete(`/api/sessions/invitations/${invite._id}`).expect(403);
    await as(owner).delete(`/api/sessions/invitations/${invite._id}`).expect(200);
    expect((await accept(stranger, invite)).status).toBe(400);
  });
});

describe('notes', () => {
  it('are limited to participants and to 5000 characters', async () => {
    const session = await createSession(owner);
    const add = (user, content) => as(user).post(`/api/sessions/${session._id}/notes`).send({ content });
    expect((await add(owner, 'First note')).status).toBe(201);
    expect((await add(stranger, 'Hi')).status).toBe(403);
    expect((await add(owner, 'x'.repeat(5001))).status).toBe(400);
    expect((await add(owner, { $gt: '' })).status).toBe(400);
  });
});

describe('basics', () => {
  it('needs a login', async () => {
    await request(app).get('/api/sessions/my-sessions').expect(401);
  });

  it('answers other websites without giving them access', async () => {
    const response = await request(app).get('/health').set('Origin', 'https://evil.example.com').expect(200);
    expect(response.headers['access-control-allow-origin']).toBeUndefined();
  });
});
