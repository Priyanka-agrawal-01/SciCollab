import { getFrontendUrls } from './origins.js';

// The value in .env.example; anyone can read it on GitHub, so it must never sign real tokens
const EXAMPLE_JWT_SECRET = 'supersecret_change_in_production';

/**
 * Problems that would make the server insecure or unusable, as readable messages
 */
export const findEnvProblems = (env = process.env) => {
  const problems = [];
  const isProduction = env.NODE_ENV === 'production';

  if (!env.JWT_SECRET) {
    problems.push('JWT_SECRET is not set. Set it to a long random value.');
  } else if (isProduction && (env.JWT_SECRET === EXAMPLE_JWT_SECRET || env.JWT_SECRET.length < 16)) {
    problems.push('JWT_SECRET is the example value or too short. Set it to a long random value.');
  }
  if (isProduction && !env.MONGO_URI) problems.push('MONGO_URI is not set.');
  if (isProduction && !getFrontendUrls(env).length) {
    problems.push('FRONTEND_URL is not set. Set it to the address of the website, e.g. https://my-site.vercel.app');
  }
  return problems;
};
