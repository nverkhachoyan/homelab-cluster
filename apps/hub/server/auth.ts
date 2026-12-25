import crypto from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import type { HubConfig } from "./config.js";

export interface AuthResult {
  ok: boolean;
  email?: string;
}

function tokenMatches(actual: string, expected: string): boolean {
  const a = Buffer.from(actual);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createAuthenticator({
  apiToken,
  cloudflareAccess,
}: Pick<HubConfig, "apiToken" | "cloudflareAccess">) {
  const issuer = `https://${cloudflareAccess?.teamDomain}`;
  const jwks = cloudflareAccess && createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));

  return async function authenticate(headers: Headers): Promise<AuthResult> {
    const authHeader = headers.get("authorization") ?? "";
    if (authHeader.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      if (token && tokenMatches(token, apiToken)) {
        return { ok: true };
      }
    }

    if (jwks) {
      const assertion = headers.get("cf-access-jwt-assertion");
      if (assertion) {
        try {
          const { payload } = await jwtVerify(assertion, jwks, {
            issuer,
            audience: cloudflareAccess.audience,
          });
          const email =
            typeof payload.email === "string"
              ? payload.email
              : (headers.get("cf-access-authenticated-user-email") ?? undefined);
          return { ok: true, email };
        } catch (err) {
          console.warn(
            "[auth] invalid Cf-Access-Jwt-Assertion:",
            err instanceof Error ? err.message : String(err),
          );
        }
      }
    }

    if (process.env.NODE_ENV !== "production" && process.env.DEV_BYPASS_AUTH === "true") {
      return { ok: true, email: "dev@localhost" };
    }

    return { ok: false };
  };
}
