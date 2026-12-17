import { randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { config } from './config.js';

export function issueCsrfToken(req: Request): string {
  if (!req.session.csrfToken) req.session.csrfToken = randomBytes(32).toString('hex');
  return req.session.csrfToken;
}
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  const a = Buffer.from(req.get('x-csrf-token') ?? '');
  const b = Buffer.from(req.session.csrfToken ?? '');
  if (!b.length || a.length !== b.length || !timingSafeEqual(a, b)) {
    res.status(403).json({ error: 'Invalid or missing CSRF token.' });
    return;
  }
  next();
}
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (!req.session.authenticated) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  next();
}
export function verifyAdminPassword(candidate: string): boolean {
  const supplied = Buffer.from(candidate);
  const expected = Buffer.from(config.ADMIN_PASSWORD);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}