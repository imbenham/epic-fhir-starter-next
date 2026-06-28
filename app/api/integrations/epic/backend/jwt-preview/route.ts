// Diagnostic endpoint: build a client_assertion JWT using our private
// key and the env-configured claims, then decode it and return the
// header + payload. Useful for verifying what we'd send to Epic before
// the actual token exchange — `invalid_client` from Epic gives us no
// hint about which claim is off, but this endpoint shows everything.
//
// Verify against Epic's expectations:
//   header: { alg: 'RS384', typ: 'JWT', kid: '<your kid in JWKS>' }
//   payload: {
//     iss: <client_id>,
//     sub: <client_id>,
//     aud: <token endpoint URL>,
//     jti: <random>,
//     exp: <unix seconds, ~4 min from now>,
//     iat: <unix seconds, now>,
//   }
//
// Not for production. Returns just claim metadata, not the JWT itself.

import { SignJWT, importPKCS8, decodeJwt, decodeProtectedHeader } from 'jose';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, join } from 'node:path';

export const dynamic = 'force-dynamic';

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.startsWith('replace-me-')) {
    throw new Error(`${name} is not set in env`);
  }
  return v;
}

export async function GET(): Promise<Response> {
  try {
    const clientId = requireEnv('EPIC_BACKEND_CLIENT_ID');
    const tokenEndpoint = requireEnv('EPIC_TOKEN_ENDPOINT');
    const kid = requireEnv('EPIC_BACKEND_KEY_ID');
    const pemPath = requireEnv('EPIC_BACKEND_PRIVATE_KEY_PATH');

    const fullPath = isAbsolute(pemPath) ? pemPath : join(process.cwd(), pemPath);
    const pem = await readFile(fullPath, 'utf-8');
    const privateKey = await importPKCS8(pem, 'RS384', { extractable: true });

    const now = Math.floor(Date.now() / 1000);
    const jwt = await new SignJWT({})
      .setProtectedHeader({ alg: 'RS384', typ: 'JWT', kid })
      .setIssuer(clientId)
      .setSubject(clientId)
      .setAudience(tokenEndpoint)
      .setJti(randomUUID())
      .setIssuedAt(now)
      .setExpirationTime(now + 240) // 4 min — SMART spec says max 5 min
      .sign(privateKey);

    const header = decodeProtectedHeader(jwt);
    const payload = decodeJwt(jwt);

    return Response.json({
      ok: true,
      header,
      payload: {
        ...payload,
        // Annotate the time fields so we don't have to mentally convert.
        iat_iso: payload.iat ? new Date(payload.iat * 1000).toISOString() : null,
        exp_iso: payload.exp ? new Date(payload.exp * 1000).toISOString() : null,
      },
      // First 60 chars + last 20 chars of the JWT, so we can verify the
      // structure (3 dot-separated base64url segments) without exposing
      // the signature.
      jwt_preview: `${jwt.slice(0, 60)}…${jwt.slice(-20)}`,
      jwt_length: jwt.length,
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}
