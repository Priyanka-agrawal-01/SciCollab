// Runs before each test file. Tests always use their own throwaway databases, never MONGO_URI from .env
const base = (process.env.TEST_MONGO_URI || 'mongodb://127.0.0.1:27017').replace(/\/+$/, '');

process.env.NODE_ENV = 'test';
process.env.PORT = '0'; // any free port
process.env.MONGO_URI = `${base}/scicollab_test_${process.env.JEST_WORKER_ID || 1}`;
process.env.JWT_SECRET = 'only-for-automated-tests';
process.env.FRONTEND_URL = 'http://localhost:5173';
process.env.MAX_UPLOAD_MB = '1';
