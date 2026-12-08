import { Request, Response, NextFunction } from "express";
import { verifySession, SESSION_COOKIE_NAME } from "../services/auth.js";

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  try {
    const token =
      req.cookies?.[SESSION_COOKIE_NAME] ||
      req.headers.authorization?.replace("Bearer ", "");

    if (!token) {
      res.status(401).json({ error: "Authentication required" });
      return;
    }

    const payload = verifySession(token);
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch {
    res.status(401).json({ error: "Authentication required" });
  }
}
