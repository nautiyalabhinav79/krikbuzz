import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { getEnv } from '../config/env.js';
import { User, type UserRole } from '../models/User.js';
import { AppError } from '../utils/appError.js';

export interface AuthUserContext {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  badge: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUserContext;
    }
  }
}

interface JwtPayloadShape {
  sub?: string;
  role?: string;
  iat?: number;
  exp?: number;
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication token is required');
    }

    const env = getEnv();
    let decoded: JwtPayloadShape;
    try {
      decoded = jwt.verify(token, env.JWT_SECRET, {
        algorithms: ['HS256'],
      }) as JwtPayloadShape;
    } catch {
      throw new AppError(401, 'INVALID_TOKEN', 'Authentication token is invalid or expired');
    }

    if (!decoded.sub || !mongoose.isValidObjectId(decoded.sub)) {
      throw new AppError(401, 'INVALID_TOKEN', 'Authentication token payload is invalid');
    }

    // Re-fetch minimal user record so bans and role changes take effect immediately
    // instead of trusting stale JWT claims.
    const user = await User.findById(decoded.sub)
      .select('name email role badge isBanned')
      .lean();

    if (!user) {
      throw new AppError(401, 'UNAUTHORIZED', 'Account no longer exists');
    }

    if (user.isBanned) {
      throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended');
    }

    req.user = {
      id: user._id.toString(),
      email: user.email,
      name: user.name,
      role: user.role,
      badge: user.badge,
    };
    next();
  } catch (err) {
    next(err);
  }
}
