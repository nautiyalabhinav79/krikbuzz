import bcrypt from 'bcrypt';
import jwt, { type SignOptions } from 'jsonwebtoken';
import { getEnv } from '../config/env.js';
import { type IUser, type PublicUserDTO, toPublicUser, User } from '../models/User.js';
import { AppError } from '../utils/appError.js';
import type { LoginInput, SignupInput } from '../validators/auth.validator.js';

export interface AuthResult {
  token: string;
  user: PublicUserDTO;
}

function signAccessToken(user: IUser): string {
  const env = getEnv();
  const options: SignOptions = {
    algorithm: 'HS256',
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    subject: user._id.toString(),
  };
  return jwt.sign({ role: user.role }, env.JWT_SECRET, options);
}

export async function signupUser(input: SignupInput): Promise<AuthResult> {
  const env = getEnv();
  const normalizedEmail = input.email.trim().toLowerCase();

  const existing = await User.findOne({ email: normalizedEmail }).select('_id').lean();
  if (existing) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const passwordHash = await bcrypt.hash(input.password, env.BCRYPT_ROUNDS);

  // Explicit allowlist: role is ALWAYS hardcoded to 'fan' and cannot be self-assigned.
  const user = await User.create({
    name: input.name.trim(),
    email: normalizedEmail,
    passwordHash,
    role: 'fan',
    badge: 'Novice',
    points: 0,
    isBanned: false,
  });

  return {
    token: signAccessToken(user),
    user: toPublicUser(user),
  };
}

export async function loginUser(input: LoginInput): Promise<AuthResult> {
  const normalizedEmail = input.email.trim().toLowerCase();

  const user = await User.findOne({ email: normalizedEmail }).select('+passwordHash');
  if (!user) {
    // Perform a dummy compare or return generic error to avoid user enumeration
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const isPasswordValid = await bcrypt.compare(input.password, user.passwordHash);
  if (!isPasswordValid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  if (user.isBanned) {
    throw new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended');
  }

  return {
    token: signAccessToken(user),
    user: toPublicUser(user),
  };
}
