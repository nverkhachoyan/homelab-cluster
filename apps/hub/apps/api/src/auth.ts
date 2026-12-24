import crypto from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { Config } from "./config.js";

export interface AuthResult {
  ok: boolean;
  via?: "bearer" | "cf-access" | "dev";
  email?: string;
}

function tokenMatches(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAuthenticator(config: Config) {
  const cfEnabled = Boolean(config.cfAccessTeamDomain && config.cfAccessAud);
  const issuer = cfEnabled ? `https://${config.cfAccessTeamDomain}` : "";
  const jwks = cfEnabled
    ? createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`))
    : null;

  return async function authenticate(headers: Headers): Promise<AuthResult> {
    const authHeader = headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      if (token && tokenMatches(token, config.apiToken)) {
        return { ok: true, via: "bearer" };
      }
    }

    if (jwks && cfEnabled) {
      const assertion = headers.get("cf-access-jwt-assertion");
      if (assertion) {
        try {
          const { payload } = await jwtVerify(assertion, jwks, {
            issuer,
            audience: config.cfAccessAud,
          });
          const email =
            typeof payload.email === "string"
              ? payload.email
              : (headers.get("cf-access-authenticated-user-email") ?? undefined);
          return { ok: true, via: "cf-access", email };
        } catch (err) {
          console.warn(
            "[auth] invalid Cf-Access-Jwt-Assertion:",
            err instanceof Error ? err.message : String(err),
          );
        }
      }
    }

    if (process.env.NODE_ENV !== "production" && process.env.DEV_BYPASS_AUTH === "true") {
      return { ok: true, via: "dev", email: "dev@localhost" };
    }

    return { ok: false };
  };
}
