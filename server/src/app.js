import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config.js';
import authRoutes from './routes/auth.js';
import ownerRoutes from './routes/owner.js';
import adminRoutes from './routes/admin.js';
import doctorRoutes from './routes/doctor.js';
import patientRoutes from './routes/patient.js';

export function createApp(db) {
  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: config.corsOrigins }));
  app.use(express.json({ limit: '50kb' }));

  app.get('/api/health', (_req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRoutes(db));
  app.use('/api/owner', ownerRoutes(db));
  app.use('/api/admin', adminRoutes(db));
  app.use('/api/doctor', doctorRoutes(db));
  app.use('/api/patient', patientRoutes(db));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Topilmadi' }));

  // Agar frontend yig'ilgan bo'lsa (npm run build), uni shu serverning o'zi ham tarqatadi
  const dist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../dist');
  if (fs.existsSync(path.join(dist, 'index.html'))) {
    app.use(express.static(dist));
    app.get('*', (_req, res) => res.sendFile(path.join(dist, 'index.html')));
  }
  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Server xatosi' });
  });
  return app;
}
