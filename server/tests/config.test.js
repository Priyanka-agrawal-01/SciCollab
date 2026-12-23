import { getFrontendUrls, getFrontendUrl, isAllowedOrigin } from '../src/config/origins.js';
import { findEnvProblems } from '../src/config/env.js';

const originalEnv = { ...process.env };
afterEach(() => { process.env = { ...originalEnv }; });

const requestFrom = (origin) => ({ get: () => origin });

describe('allowed websites', () => {
  it('accepts several addresses and ignores trailing slashes', () => {
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://one.vercel.app/, https://two.example.com';
    expect(getFrontendUrls()).toEqual(['https://one.vercel.app', 'https://two.example.com']);
    expect(isAllowedOrigin('https://one.vercel.app')).toBe(true);
    expect(isAllowedOrigin('https://two.example.com')).toBe(true);
    expect(isAllowedOrigin('https://evil.example.com')).toBe(false);
  });

  it('allows localhost only outside production', () => {
    process.env.FRONTEND_URL = 'https://one.vercel.app';
    process.env.NODE_ENV = 'development';
    expect(isAllowedOrigin('http://localhost:5174')).toBe(true);
    expect(isAllowedOrigin('http://localhost.evil.com')).toBe(false);
    process.env.NODE_ENV = 'production';
    expect(isAllowedOrigin('http://localhost:5174')).toBe(false);
  });

  it('builds invite links for the site the request came from', () => {
    process.env.NODE_ENV = 'production';
    process.env.FRONTEND_URL = 'https://one.vercel.app/,https://two.example.com';
    expect(getFrontendUrl(requestFrom('https://two.example.com'))).toBe('https://two.example.com');
    expect(getFrontendUrl(requestFrom('https://evil.example.com'))).toBe('https://one.vercel.app');
    expect(getFrontendUrl(requestFrom(undefined))).toBe('https://one.vercel.app');
  });
});

describe('on Vercel', () => {
  const vercel = { VERCEL_PROJECT_PRODUCTION_URL: 'site.vercel.app', VERCEL_URL: 'site-abc123.vercel.app' };

  it('accepts the addresses Vercel provides without FRONTEND_URL', () => {
    process.env = { NODE_ENV: 'production', ...vercel };
    expect(isAllowedOrigin('https://site.vercel.app')).toBe(true);
    expect(isAllowedOrigin('https://site-abc123.vercel.app')).toBe(true);
    expect(isAllowedOrigin('https://other.vercel.app')).toBe(false);
  });

  it('makes invite links for the deployment being used, or the live site', () => {
    process.env = { NODE_ENV: 'production', ...vercel };
    expect(getFrontendUrl(requestFrom('https://site-abc123.vercel.app'))).toBe('https://site-abc123.vercel.app');
    expect(getFrontendUrl(requestFrom(undefined))).toBe('https://site.vercel.app');
  });

  it('starts without FRONTEND_URL', () => {
    expect(findEnvProblems({
      NODE_ENV: 'production', JWT_SECRET: 'a-long-random-secret-value', MONGO_URI: 'mongodb://db/vizdb', ...vercel
    })).toEqual([]);
  });
});

describe('startup settings', () => {
  const good = {
    NODE_ENV: 'production',
    JWT_SECRET: 'a-long-random-secret-value',
    MONGO_URI: 'mongodb://db/vizdb',
    FRONTEND_URL: 'https://one.vercel.app'
  };

  it('accepts a complete production setup', () => {
    expect(findEnvProblems(good)).toEqual([]);
  });

  it('rejects the example secret and missing settings in production', () => {
    expect(findEnvProblems({ ...good, JWT_SECRET: 'supersecret_change_in_production' })).toHaveLength(1);
    expect(findEnvProblems({ NODE_ENV: 'production' })).toHaveLength(3);
  });

  it('allows the example secret in development', () => {
    expect(findEnvProblems({ NODE_ENV: 'development', JWT_SECRET: 'supersecret_change_in_production' })).toEqual([]);
  });
});
