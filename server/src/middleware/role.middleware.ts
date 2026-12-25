import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '../models/User.js';
import { AppError } from '../utils/appError.js';

/**
 * Server-side role enforcement middleware. Must always be mounted after `requireAuth`.
 */
export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication is required'));
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      next(new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
      return;
    }

    next();
  };
}
