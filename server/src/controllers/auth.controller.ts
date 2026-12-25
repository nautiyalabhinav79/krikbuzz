import type { Request, Response } from 'express';
import { loginUser, signupUser } from '../services/auth.service.js';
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
