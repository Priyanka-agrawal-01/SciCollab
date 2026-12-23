import { Server } from 'socket.io';
import { corsOrigin } from './config/origins.js';

const setupSocketServer = (server) => {
  const io = new Server(server, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST'],
      credentials: true
    },
    transports: ['websocket', 'polling']
  });

  return { io };
};

export default setupSocketServer;
