// The server is on the same address as the website on Vercel and in any other production build.
// A server hosted somewhere else, e.g. on Render, needs VITE_API_URL and VITE_SOCKET_URL.
const isSameAddress = import.meta.env.PROD || import.meta.env.VITE_ON_VERCEL;
const server = isSameAddress ? window.location.origin : 'http://localhost:5000';

const withoutEndSlash = (url) => url.replace(/\/+$/, '');

export const API_URL = withoutEndSlash(import.meta.env.VITE_API_URL || `${server}/api`);
export const SOCKET_URL = withoutEndSlash(import.meta.env.VITE_SOCKET_URL || server);
