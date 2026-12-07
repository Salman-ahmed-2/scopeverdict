import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export function requireInternalServiceAuth(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const expected = process.env.SERVICE_AUTH_TOKEN;
  const authorization = req.header('authorization') || '';
  const prefix = 'Bearer ';
  if (!expected) {
    res.status(503).json({ error: 'Internal service authentication is not configured.' });
    return;
  }
  if (!authorization.startsWith(prefix)) {
    res.status(401).json({ error: 'Unauthorized service request.' });
    return;
  }

  const providedBuffer = Buffer.from(authorization.slice(prefix.length));
  const expectedBuffer = Buffer.from(expected);
  if (
    providedBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(providedBuffer, expectedBuffer)
  ) {
    res.status(401).json({ error: 'Unauthorized service request.' });
    return;
  }
  next();
}
