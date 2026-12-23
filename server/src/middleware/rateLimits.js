import rateLimit from 'express-rate-limit';

const isProduction = process.env.NODE_ENV === 'production';
const MINUTE = 60 * 1000;

// Replies in the same JSON format as the rest of the API so the client can show the message
const createLimiter = ({ message, ...options }) => rateLimit({
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({ success: false, message }),
  ...options
});

export const apiLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  max: isProduction ? 600 : 5000,
  message: 'Too many requests. Please wait a few minutes and try again.'
});

// Slows down password guessing: only failed logins count, per address and account
export const loginLimiter = createLimiter({
  windowMs: 15 * MINUTE,
  max: isProduction ? 10 : 100,
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `${req.ip}|${String(req.body?.email || '').trim().toLowerCase()}`,
  message: 'Too many failed login attempts. Please wait 15 minutes and try again.'
});

export const registerLimiter = createLimiter({
  windowMs: 60 * MINUTE,
  max: isProduction ? 20 : 500,
  message: 'Too many new accounts from this address. Please try again later.'
});

export const uploadLimiter = createLimiter({
  windowMs: 60 * MINUTE,
  max: isProduction ? 20 : 200,
  message: 'Too many file uploads. Please try again later.'
});
