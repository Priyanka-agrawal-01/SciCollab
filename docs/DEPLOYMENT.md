# Deployment Guide

This guide covers deploying the SciCollab platform in various environments.

## Table of Contents

1. [Local Development](#local-development)
2. [Docker Deployment](#docker-deployment)
3. [Production Deployment](#production-deployment)
4. [Environment Variables](#environment-variables)
5. [Database Setup](#database-setup)
6. [Troubleshooting](#troubleshooting)

---

## Local Development

### Prerequisites

- Node.js 22
- MongoDB 5.0+
- npm or yarn

### Backend Setup

```bash
# Navigate to server directory
cd server

# Install dependencies
npm install

# Create .env file
cp .env.example .env

# Edit .env with your configuration
# Set MONGO_URI, JWT_SECRET, etc.

# Start development server
npm run dev
```

The backend will run on `http://localhost:5000`

### Frontend Setup

```bash
# Navigate to client directory
cd client

# Install dependencies
npm install

# Create .env file
cp .env.example .env

# Edit .env with backend URL
# VITE_API_URL=http://localhost:5000/api
# VITE_SOCKET_URL=http://localhost:5000

# Start development server
npm run dev
```

The frontend will run on `http://localhost:5173`

### MongoDB Setup

**Option 1: Local MongoDB**

```bash
# Install MongoDB
# Windows: Download from mongodb.com
# Mac: brew install mongodb-community
# Linux: sudo apt-get install mongodb

# Start MongoDB
mongod --dbpath /path/to/data/directory
```

**Option 2: MongoDB Atlas (Cloud)**

1. Create account at mongodb.com/atlas
2. Create a cluster
3. Get connection string
4. Update `MONGO_URI` in `.env`

---

## Docker Deployment

### Quick Start

```bash
# From project root
docker-compose up --build
```

This will start:
- MongoDB on port 27017
- Backend on port 5000
- Frontend on port 5173

### Access the Application

- Frontend: http://localhost:5173
- Backend API: http://localhost:5000/api
- MongoDB: localhost:27017

### Stop Services

```bash
docker-compose down
```

### View Logs

```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f server
docker-compose logs -f client
```

### Rebuild After Changes

```bash
docker-compose down
docker-compose up --build
```

---

## Production Deployment

The website goes on Vercel. The server can run on Render or on Vercel; `vercel.json` works for both.

| | Server on Render | Server on Vercel |
| --- | --- | --- |
| Live sessions | Everyone reaches the same server | Two people can land on different copies of the server and then don't see each other's changes. Fixing that needs a shared store such as Redis |
| Live connections | Stay open | Closed at the function's time limit (5 minutes on the free plan); the site reconnects by itself |
| Model uploads | Up to `MAX_UPLOAD_MB` (100) | About 4 MB, because Vercel refuses requests over 4.5 MB |
| Setup | Two dashboards | One dashboard |

In both cases the database is on MongoDB Atlas, and **Network Access** there must allow the server's address. Vercel's
addresses change, so a server on Vercel needs `0.0.0.0/0` together with a strong database password.

### Option A: Vercel (website) + Render (server)

**Render → New → Web Service**, connected to this repository:

| Setting | Value |
| --- | --- |
| Root Directory | *(empty)* |
| Build Command | `npm ci --workspace server --omit=dev` |
| Start Command | `npm start` |
| Health Check Path | `/health` |

Environment variables on Render:

| Name | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGO_URI` | Connection string from Atlas, with the database name `vizdb` before the `?` |
| `JWT_SECRET` | A long random value (Render can generate it) |
| `FRONTEND_URL` | Address of the website, e.g. `https://my-site.vercel.app`. Separate several with commas |

Environment variables on Vercel, followed by a new deployment:

| Name | Value |
| --- | --- |
| `VITE_API_URL` | `https://<render-address>/api` |
| `VITE_SOCKET_URL` | `https://<render-address>` |

### Option B: everything on Vercel

`vercel.json` defines two services in one project, on one address:

| Service | Folder | Public paths |
| --- | --- | --- |
| `server` | `server/` | `/api/*`, `/socket.io/*` (live sessions), `/health` |
| `client` | `client/` | everything else |

There are no bindings, because the website runs in the visitor's browser and the server only calls MongoDB.

Environment variables on Vercel:

| Name | Value |
| --- | --- |
| `MONGO_URI` | As above |
| `JWT_SECRET` | A long random value |

Leave `VITE_API_URL` and `VITE_SOCKET_URL` unset so the website uses its own address. `FRONTEND_URL` is only needed for a
custom domain that isn't the project's main one.

`vercel dev` runs both services locally, but its server doesn't accept WebSockets, so live sessions don't connect there. Use
`npm run dev:server` and `npm run dev:client` to work on those.

### Check the deployment

Open `/health` on the server's address: it should answer with `"database":"connected"`. The server stops at startup and
writes the reason to the log when a required variable is missing or `JWT_SECRET` is too weak.

### 1. Server Setup

#### VPS/Cloud Server (AWS, DigitalOcean, etc.)

**Requirements:**
- Ubuntu 20.04+ or similar
- 2GB RAM minimum
- 20GB disk space
- Node.js 22
- MongoDB 5.0+
- Nginx (for reverse proxy)

**Installation:**

```bash
# Update system
sudo apt update && sudo apt upgrade -y

# Install Node.js
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs

# Install MongoDB
wget -qO - https://www.mongodb.org/static/pgp/server-5.0.asc | sudo apt-key add -
echo "deb [ arch=amd64,arm64 ] https://repo.mongodb.org/apt/ubuntu focal/mongodb-org/5.0 multiverse" | sudo tee /etc/apt/sources.list.d/mongodb-org-5.0.list
sudo apt update
sudo apt install -y mongodb-org

# Start MongoDB
sudo systemctl start mongod
sudo systemctl enable mongod

# Install Nginx
sudo apt install -y nginx

# Install PM2 (process manager)
sudo npm install -g pm2
```

### 2. Deploy Backend

```bash
# Clone repository
git clone <your-repo-url>
cd SciCollab/server

# Install dependencies
npm install --omit=dev

# Create production .env
nano .env
```

**Production .env:**
```env
PORT=5000
MONGO_URI=mongodb://localhost:27017/vizdb_prod
JWT_SECRET=your-super-secure-secret-key-change-this
FRONTEND_URL=https://yourdomain.com
MAX_UPLOAD_MB=100
NODE_ENV=production
```

```bash
# Start with PM2
pm2 start server.js --name scicollab-backend

# Save PM2 configuration
pm2 save
pm2 startup
```

### 3. Deploy Frontend

```bash
cd ../client

# Install dependencies
npm install

# Create production .env
nano .env
```

**Production .env:**
```env
VITE_API_URL=https://api.yourdomain.com/api
VITE_SOCKET_URL=https://api.yourdomain.com
```

```bash
# Build for production
npm run build

# The build output is in ./dist
# Copy to Nginx web root
sudo cp -r dist/* /var/www/scicollab/
```

### 4. Configure Nginx

```bash
sudo nano /etc/nginx/sites-available/scicollab
```

**Nginx Configuration:**

```nginx
# Backend API
server {
    listen 80;
    server_name api.yourdomain.com;

    # Must be at least MAX_UPLOAD_MB; the Nginx default of 1 MB blocks most models
    client_max_body_size 110m;

    location / {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    
    # WebSocket support
    location /socket.io/ {
        proxy_pass http://localhost:5000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}

# Frontend
server {
    listen 80;
    server_name yourdomain.com www.yourdomain.com;

    root /var/www/scicollab;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    # Cache static assets
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

```bash
# Enable site
sudo ln -s /etc/nginx/sites-available/scicollab /etc/nginx/sites-enabled/

# Test configuration
sudo nginx -t

# Restart Nginx
sudo systemctl restart nginx
```

### 5. SSL Certificate (Let's Encrypt)

```bash
# Install Certbot
sudo apt install -y certbot python3-certbot-nginx

# Get certificates
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
sudo certbot --nginx -d api.yourdomain.com

# Auto-renewal is set up automatically
```

### 6. Firewall Configuration

```bash
# Allow HTTP, HTTPS, and SSH
sudo ufw allow 22
sudo ufw allow 80
sudo ufw allow 443
sudo ufw enable
```

---

## Environment Variables

### Backend (.env)

```env
# Server Configuration
PORT=5000
NODE_ENV=production

# Database
MONGO_URI=mongodb://localhost:27017/vizdb

# Authentication
JWT_SECRET=your-super-secure-secret-key

# CORS
FRONTEND_URL=https://yourdomain.com

# File Upload
MAX_UPLOAD_MB=100

# Number of proxies in front of the server (default 1 in production)
TRUST_PROXY=1
```

### Frontend (.env)

```env
# API Configuration
VITE_API_URL=https://api.yourdomain.com/api
VITE_SOCKET_URL=https://api.yourdomain.com
```

---

## Database Setup

### Backup

```bash
# Backup MongoDB
mongodump --db vizdb --out /backups/$(date +%Y%m%d)

# Compress backup
tar -czf /backups/vizdb-$(date +%Y%m%d).tar.gz /backups/$(date +%Y%m%d)
```

### Restore

```bash
# Restore from backup
mongorestore --db vizdb /backups/20240101/vizdb
```

### Indexes

The application automatically creates indexes, but you can verify:

```javascript
// Connect to MongoDB
mongo vizdb

// Check indexes
db.users.getIndexes()
db.sessions.getIndexes()
db.annotations.getIndexes()
```

---

## Troubleshooting

### Backend Won't Start

```bash
# Check logs
pm2 logs scicollab-backend

# Check MongoDB
sudo systemctl status mongod

# Check port availability
sudo netstat -tulpn | grep 5000
```

### Frontend Build Fails

```bash
# Clear cache
rm -rf node_modules
npm install

# Check environment variables
cat .env
```

### Socket Connection Issues

1. Check CORS configuration in backend
2. Verify WebSocket proxy in Nginx
3. Check firewall rules
4. Ensure SSL is configured correctly

### MongoDB Connection Issues

```bash
# Check MongoDB status
sudo systemctl status mongod

# Check MongoDB logs
sudo tail -f /var/log/mongodb/mongod.log

# Test connection
mongo --eval "db.adminCommand('ping')"
```

### File Upload Issues

1. Check `MAX_UPLOAD_MB` in .env
2. Verify GridFS is working: `mongo vizdb --eval "db.uploads.files.find()"`
3. Check disk space: `df -h`
4. Review Nginx client_max_body_size

---

## Performance Optimization

### Frontend

- Use production build: `npm run build`
- Enable Nginx caching
- Use CDN for static assets

### Database

- Create appropriate indexes
- Use MongoDB connection pooling
- Regular backups and maintenance

### Monitoring

```bash
# Install monitoring tools
npm install -g pm2

# Monitor with PM2
pm2 monit

# Set up alerts
pm2 install pm2-logrotate
```

---

## Security Checklist

- [ ] Change default JWT_SECRET
- [ ] Enable HTTPS with SSL certificate
- [ ] Configure firewall rules
- [ ] Set up MongoDB authentication
- [ ] Regular security updates
- [ ] Implement backup strategy
- [ ] Monitor logs for suspicious activity
- [ ] Use environment variables for secrets
- [ ] Enable CORS only for your domain

---

## Scaling

### Horizontal Scaling

- Use load balancer (Nginx, AWS ALB)
- Multiple backend instances (needs a Socket.IO adapter such as Redis, because live sessions are kept in memory)
- Shared MongoDB (replica set)
- Redis for session management

### Vertical Scaling

- Increase server resources
- Optimize database queries
- Use CDN for static assets
- Implement caching strategies

---

## Support

For issues or questions:
- Create an issue on GitHub
- Check documentation in `/docs`
- Review logs for error messages
