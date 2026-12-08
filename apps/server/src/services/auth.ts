import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import type { CookieOptions } from "express";

export const SESSION_COOKIE_NAME = "session";

interface SessionPayload {
  sub: string;
  email: string;
}

export function generateOtp(): string {
  return crypto.randomInt(100_000, 999_999).toString();
}

export function signSession(userId: string, email: string): string {
  return jwt.sign({ sub: userId, email } satisfies SessionPayload, env.jwtSecret, {
    expiresIn: "7d",
  });
}

export function verifySession(token: string): SessionPayload {
  return jwt.verify(token, env.jwtSecret) as SessionPayload;
}

export function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: env.isProduction ? "none" : "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
    path: "/",
  };
}
