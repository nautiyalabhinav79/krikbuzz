import bcrypt from 'bcrypt';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { getEnv } from '../config/env.js';
import { User } from '../models/User.js';
import { logger } from '../utils/logger.js';

/**
 * CLI-only admin bootstrap script.
 * Admins cannot be created or self-assigned via any public HTTP endpoint.
 */
async function seedAdmin(): Promise<void> {
  const env = getEnv();
  const name = (process.env.ADMIN_NAME ?? '').trim();
  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';

  if (name.length < 2) {
    throw new Error('ADMIN_NAME must be set (min 2 chars)');
  }
  if (!email.includes('@')) {
    throw new Error('ADMIN_EMAIL must be a valid email address');
  }
  if (password.length < 12) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters long');
  }

  await connectDatabase(env.MONGODB_URI);

  try {
    const existing = await User.findOne({ email }).exec();
    const passwordHash = await bcrypt.hash(password, env.BCRYPT_ROUNDS);

    if (existing) {
      existing.name = name;
      existing.role = 'admin';
      existing.badge = 'Admin';
      existing.passwordHash = passwordHash;
      existing.isBanned = false;
      await existing.save();
      logger.info('Existing user updated to admin', { email, id: existing._id.toString() });
    } else {
      const admin = await User.create({
        name,
        email,
        passwordHash,
        role: 'admin',
        badge: 'Admin',
        points: 0,
        isBanned: false,
      });
      logger.info('Admin user created', { email, id: admin._id.toString() });
    }
  } finally {
    await disconnectDatabase();
  }
}

seedAdmin().catch((err) => {
  logger.error('Admin seed failed', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
