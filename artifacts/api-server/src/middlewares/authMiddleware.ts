import type { Request, Response, NextFunction } from "express";
import { getFirebaseAuth } from "../lib/firebaseAdmin.js";

export interface AuthUser {
  uid: string;
  phone_number?: string;
  email?: string;
  name?: string;
  picture?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

async function verifyToken(req: Request): Promise<AuthUser | null> {
  const authHeader = req.headers["authorization"];
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7);
  try {
    const decoded = await getFirebaseAuth().verifyIdToken(token);
    return {
      uid: decoded.uid,
      phone_number: decoded.phone_number,
      email: decoded.email,
      name: decoded.name,
      picture: decoded.picture,
    };
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const user = await verifyToken(req);
  if (!user) {
    res.status(401).json({ error: "Unauthorized" });
    return;
  }
  req.user = user;
  next();
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  const user = await verifyToken(req);
  if (user) req.user = user;
  next();
}
