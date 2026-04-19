import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';

import authRoutes from './routes/auth.js';
import usersRoutes from './routes/users.js';
import tontinesRoutes from './routes/tontines.js';
import membersRoutes from './routes/members.js';
import walletRoutes from './routes/wallet.js';
import contractsRoutes from './routes/contracts.js';
import ehouwiyaRoutes from './routes/ehouwiya.js';
import adminRoutes from './routes/admin.js';

import { defaultLimiter } from './middleware/rateLimiter.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const allowedOrigins = [
  process.env.FRONTEND_URL,
  process.env.ADMIN_URL,
  process.env.EHOUWIYA_MOCK_PORTAL_URL,
].filter((o): o is string => typeof o === 'string' && o.length > 0);

app.use(helmet());
app.use(
  cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));

// Indispensable pour que express-rate-limit lise la bonne IP derrière un proxy (Vercel/Railway)
app.set('trust proxy', 1);

app.use('/api', defaultLimiter);

app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'WE Backend',
    timestamp: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api/users', usersRoutes);
app.use('/api/tontines', tontinesRoutes);
app.use('/api/members', membersRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/contracts', contractsRoutes);
app.use('/api/ehouwiya', ehouwiyaRoutes);
app.use('/api/admin', adminRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`WE Backend running on port ${PORT}`);
});

export default app;
