import './src/config/loadEnv.js';
import express from 'express';
import http from 'http';
import mongoose from 'mongoose';
import cors from 'cors';
import setupSocketServer from './src/socketServer.js';
import helmet from 'helmet';

// Import routes
import authRoutes from './src/routes/authRoutes.js';
import fileRoutes from './src/routes/fileRoutes.js';
import sessionRoutes from './src/routes/sessionRoutes.js';
import annotationRoutes from './src/routes/annotationRoutes.js';

// Import middleware
import { errorHandler, notFound } from './src/middleware/errorHandler.js';
import { apiLimiter, uploadLimiter } from './src/middleware/rateLimits.js';

// Import socket handlers
import { initializeSocketHandlers } from './src/sockets/sessionSocket.js';
import { initializeDrawHandlers } from './src/sockets/draw.js';
import { initializeShapeHandlers } from './src/sockets/shapes.js';

// Import logger
import logger from './src/utils/logger.js';
import { maskMongoUri } from './src/utils/maskUri.js';
import { corsOrigin, getFrontendUrls } from './src/config/origins.js';
import { findEnvProblems } from './src/config/env.js';

// Refuse to start with settings that would be insecure or leave the site unusable
const envProblems = findEnvProblems();
if (envProblems.length) {
  envProblems.forEach(problem => console.error(`Configuration problem: ${problem}`));
  process.exit(1);
}

// Initialize express app
const app = express();

// Behind a hosting provider's proxy every visitor looks like the proxy, so read the real address from
// X-Forwarded-For. TRUST_PROXY is the number of proxies in front of the server.
const trustedProxies = Number(process.env.TRUST_PROXY ?? (process.env.NODE_ENV === 'production' ? 1 : 0));
app.set('trust proxy', Number.isInteger(trustedProxies) && trustedProxies >= 0 ? trustedProxies : 0);

// Create HTTP server
const server = http.createServer(app);

// Setup WebSocket server
const { io } = setupSocketServer(server);

// Initialize socket handlers
initializeSocketHandlers(io);
initializeDrawHandlers(io);
initializeShapeHandlers(io);

// Make io accessible to routes
app.set('io', io);

// Middleware
app.use(helmet());

// CORS configuration
const corsOptions = {
  origin: corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};
app.use(cors(corsOptions));

// Handle preflight requests
app.options('*', cors(corsOptions));

// Parse JSON bodies
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting (login and sign-up have their own stricter limits in authRoutes)
app.use('/api/', apiLimiter);
app.use('/api/files/upload', uploadLimiter);

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    success: true, 
    message: 'Server is running',
    database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/files', fileRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/annotations', annotationRoutes);

// 404 handler
app.use(notFound);

// Error handler
app.use(errorHandler);

// MongoDB connection
const connectDB = async () => {
  try {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/vizdb';
    console.log('Connecting to MongoDB:', maskMongoUri(mongoUri));
    
    await mongoose.connect(mongoUri);
    logger.info('MongoDB connected successfully');
  } catch (error) {
    logger.error('MongoDB connection error:', error);
    process.exit(1);
  }
};
  
// Connect to database
connectDB();

// Handle MongoDB connection events
mongoose.connection.on('disconnected', () => {
  logger.warn('MongoDB disconnected');
});

mongoose.connection.on('error', (err) => {
  logger.error('MongoDB error:', err);
});

// Start the server
const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  logger.info(`Server running on port ${PORT}`);
  logger.info(`API URL: http://localhost:${PORT}/api`);
  logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
  logger.info(`Frontend URL: ${getFrontendUrls().join(', ') || 'any localhost address (development)'}`);
});

// Graceful shutdown: hosts send SIGTERM before replacing the server with a new version
let isShuttingDown = false;
const shutdown = async (signal) => {
  if (isShuttingDown) return;
  isShuttingDown = true;
  logger.info(`${signal} received: shutting down`);

  // Don't hang forever if a connection refuses to close
  setTimeout(() => process.exit(1), 10000).unref();

  try {
    // Disconnects live sessions (browsers reconnect to the new server) and closes the HTTP server
    await io.close();
    await mongoose.connection.close();
    logger.info('Shutdown complete');
    process.exit(0);
  } catch (error) {
    logger.error('Shutdown error:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

// Vercel Serverless Configuration: Disable default body parser to allow multer to handle multipart/form-data uploads
export const config = {
  api: {
    bodyParser: false,
  },
};

export { app, server, io };

// Vercel sends requests to the default export. It has to be the HTTP server, not the Express app,
// because live sessions connect to the HTTP server.
export default server;
