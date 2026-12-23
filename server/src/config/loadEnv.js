// Import this before anything else: other modules read process.env while they are being imported
import 'dotenv/config';

// Deployments on Vercel are always production, also previews ("development" is `vercel dev`)
if (['production', 'preview'].includes(process.env.VERCEL_ENV)) {
  process.env.NODE_ENV = 'production';
}
