import type { Request, Response } from 'express';
import { toPublicUser, User } from '../models/User.js';
import { loginUser, signupUser } from '../services/auth.service.js';
import { AppError } from '../utils/appError.js';
import type { LoginInput, SignupInput } from '../validators/auth.validator.js';

export async function signup(
  req: Request<Record<string, string>, unknown, SignupInput>,
  res: Response,
): Promise<void> {
  const result = await signupUser(req.body);
  res.status(201).json(result);
}

export async function login(
  req: Request<Record<string, string>, unknown, LoginInput>,
  res: Response,
): Promise<void> {
  const result = await loginUser(req.body);
  res.status(200).json(result);
}

export async function me(req: Request, res: Response): Promise<void> {
  if (!req.user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication is required');
  }
  const user = await User.findById(req.user.id).exec();
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Account no longer exists');
  }
  res.status(200).json({ user: toPublicUser(user) });
}
