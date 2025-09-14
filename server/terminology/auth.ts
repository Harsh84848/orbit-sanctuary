import type { Request, Response, NextFunction } from "express";
import { createRemoteJWKSet, jwtVerify, JWTVerifyOptions } from "jose";

export interface AuthUser {
  sub?: string;
  scope?: string;
  [k: string]: any;
}

declare global {
  // eslint-disable-next-line no-var
  var __jwks__: ReturnType<typeof createRemoteJWKSet> | undefined;
}

export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : undefined;
  if (!token) return res.status(401).json({ error: "missing_bearer_token" });

  const issuer = process.env.ABHA_ISSUER;
  const audience = process.env.ABHA_AUDIENCE;
  const jwksUrl = process.env.ABHA_JWKS_URL;
  const devSecret = process.env.DEV_JWT_SECRET;

  try {
    if (jwksUrl) {
      if (!global.__jwks__) global.__jwks__ = createRemoteJWKSet(new URL(jwksUrl));
      const opts: JWTVerifyOptions = {};
      if (issuer) opts.issuer = issuer;
      if (audience) opts.audience = audience;
      const { payload } = await jwtVerify(token, global.__jwks__, opts);
      (req as any).user = payload as AuthUser;
      return next();
    }

    if (devSecret) {
      const enc = new TextEncoder();
      const key = enc.encode(devSecret);
      const { payload } = await jwtVerify(token, key, {});
      (req as any).user = payload as AuthUser;
      return next();
    }

    return res.status(501).json({ error: "auth_not_configured", message: "Set ABHA_JWKS_URL or DEV_JWT_SECRET" });
  } catch (e: any) {
    return res.status(401).json({ error: "invalid_token", message: e?.message ?? "verify_failed" });
  }
}
