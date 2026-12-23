import mongoose from 'mongoose';
import request from 'supertest';
import app, { server, io } from '../server.js';

export { app, server, io };

const TRIANGLE_OBJ = 'v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n';

export const connect = async () => {
  await mongoose.connection.asPromise();
  await clearDatabase();
};

export const clearDatabase = async () => {
  // Never touch anything but the throwaway test databases
  if (!mongoose.connection.name.startsWith('scicollab_test_')) {
    throw new Error(`Refusing to clear database "${mongoose.connection.name}"`);
  }
  await Promise.all(
    (await mongoose.connection.db.collections()).map(collection => collection.deleteMany({}))
  );
};

export const disconnect = async () => {
  await clearDatabase();
  await mongoose.connection.dropDatabase();
  await io.close();
  await mongoose.connection.close();
};

let userCount = 0;
export const createUser = async (name = 'Test User') => {
  userCount += 1;
  const response = await request(app)
    .post('/api/auth/register')
    .send({ name, email: `user${userCount}@example.com`, password: 'password123' })
    .expect(201);
  const { user, token } = response.body.data;
  return { id: user._id, name, email: user.email, token };
};

// Authenticated request, e.g. as(user).get('/api/sessions/my-sessions')
export const as = (user) => Object.fromEntries(
  ['get', 'post', 'put', 'delete'].map(method => [
    method,
    (url) => request(app)[method](url).set('Authorization', `Bearer ${user.token}`)
  ])
);

export const uploadModel = async (user, name = 'model.obj', content = TRIANGLE_OBJ) => {
  const response = await as(user).post('/api/files/upload').attach('file', Buffer.from(content), name).expect(201);
  return response.body.data.file;
};

export const createSession = async (owner, name = 'Test session') => {
  const file = await uploadModel(owner);
  const response = await as(owner).post('/api/sessions').send({ name, fileId: file._id }).expect(201);
  return { ...response.body.data.session, file };
};

export const createInvite = async (owner, session, options = {}) => {
  const response = await as(owner).post(`/api/sessions/${session._id}/invite`).send(options).expect(201);
  return response.body.data.invitation;
};
