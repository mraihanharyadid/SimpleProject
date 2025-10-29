SimpleWebRTC
============

A minimal business-style React + Node.js app with Tailwind CSS.
The Node.js server serves the frontend build and exposes a single API endpoint.

How to run (development):
1. Install dependencies for frontend and backend:
   - cd frontend
   - npm install
   - cd ../backend
   - npm install

2. Run frontend in dev mode (optional):
   - cd frontend
   - npm start
   - React dev server runs on http://localhost:3000 and proxies API requests to backend when configured.

3. Build frontend and run backend to serve combined app:
   - cd frontend
   - npm install
   - npm run build
   - cd ../backend
   - npm install
   - npm start
   - Open http://localhost:5000

Notes:
- Tailwind is configured (devDependencies added). Run `npm install` to fetch them.
- This project is packaged as a single zip for easy download.
