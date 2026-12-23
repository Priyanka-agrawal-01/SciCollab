import dotenv from 'dotenv';
import { maskMongoUri } from './src/utils/maskUri.js';

dotenv.config();

console.log('=== Environment Variables ===');
console.log('PORT:', process.env.PORT);
console.log('MONGO_URI:', maskMongoUri(process.env.MONGO_URI));
console.log('JWT_SECRET:', process.env.JWT_SECRET ? '(set)' : '(missing)');
console.log('FRONTEND_URL:', process.env.FRONTEND_URL);
console.log('MAX_UPLOAD_MB:', process.env.MAX_UPLOAD_MB);
console.log('NODE_ENV:', process.env.NODE_ENV);
console.log('============================');
