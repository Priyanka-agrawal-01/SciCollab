const LOCAL_ORIGIN = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;

const isProduction = () => process.env.NODE_ENV === 'production';

// On Vercel the website and the server share these addresses: the live site, the branch, this deployment
const getVercelUrls = (env) => [env.VERCEL_PROJECT_PRODUCTION_URL, env.VERCEL_BRANCH_URL, env.VERCEL_URL]
  .filter(Boolean)
  .map(host => `https://${host}`);

/**
 * Frontend addresses from FRONTEND_URL (one, or several separated by commas), then the ones Vercel provides.
 * Trailing slashes are dropped because browsers send origins without them.
 */
export const getFrontendUrls = (env = process.env) => [
  ...(env.FRONTEND_URL || '').split(',').map(url => url.trim().replace(/\/+$/, '')).filter(Boolean),
  ...getVercelUrls(env)
];

/**
 * Requests without an origin (curl, health checks) are allowed; localhost is only allowed in development
 */
export const isAllowedOrigin = (origin) => {
  if (!origin) return true;
  if (getFrontendUrls().includes(origin)) return true;
  return !isProduction() && LOCAL_ORIGIN.test(origin);
};

// Shared by the REST API and Socket.IO so both accept the same sites
export const corsOrigin = (origin, callback) => callback(null, isAllowedOrigin(origin));

/**
 * Address used in invitation links: the site the request came from, otherwise the first FRONTEND_URL
 */
export const getFrontendUrl = (req) => {
  const origin = req?.get('origin');
  if (origin && isAllowedOrigin(origin)) return origin;
  return getFrontendUrls()[0] || 'http://localhost:5173';
};
