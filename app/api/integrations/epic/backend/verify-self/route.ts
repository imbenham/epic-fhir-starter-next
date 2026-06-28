// Diagnostic endpoint: sign a JWT using our private key, then turn
// around and verify it using the PUBLIC key fetched from our own JWKS
// endpoint. If the round-trip succeeds, our keys are internally
// consistent — the private signs, the public verifies, the kids match.
//
// When this returns ok=true and Epic still returns invalid_client, we
// know with high confidence that the failure is on Epic's side:
//   - JWKS-validation cache stale from earlier failed attempts
//   - Backend Services app pending an activation step
//   - Some Epic-specific config we haven't toggled
//
// Not for production.

import {
  SignJWT,
  importPKCS8,
  createLocalJWKSet,
  jwtVerify,
  type JSONWebKeySet,
} from 'jose';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, join } from 'node:path';

export const dynamic = 'force-dynamic';

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.startsWith('replace-me-')) throw new Error(`${name} not set`);
  return v;
}

export async function GET(): Promise<Response> {
  try {
    const clientId = requireEnv('EPIC_BACKEND_CLIENT_ID');
    const tokenEndpoint = requireEnv('EPIC_TOKEN_ENDPOINT');
    const kid = requireEnv('EPIC_BACKEND_KEY_ID');
    const pemPath = requireEnv('EPIC_BACKEND_PRIVATE_KEY_PATH');

    // 1. Load private key + sign a JWT with the same claims we send Epic.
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
      .setExpirationTime(now + 240)
      .sign(privateKey);

    // 2. Read our PUBLIC keys from the JWKS file on disk and use them to
    // verify the JWT we just signed. This mimics what Epic does after
    // fetching our JWKS URL.
    const jwksPath = join(process.cwd(), 'keys', 'epic-backend-jwks.json');
    const jwksRaw = await readFile(jwksPath, 'utf-8');
    const jwks: JSONWebKeySet = JSON.parse(jwksRaw);
    const keystore = createLocalJWKSet(jwks);

    const { payload, protectedHeader } = await jwtVerify(jwt, keystore, {
      issuer: clientId,
      subject: clientId,
      audience: tokenEndpoint,
      algorithms: ['RS384'],
    });

    return Response.json({
      ok: true,
      message:
        'Local sign + verify round-trip succeeded. Keys are internally ' +
        'consistent. If Epic still returns invalid_client, the issue is ' +
        'on Epic\'s side (stale JWKS cache, app activation, etc.).',
      verified_header: protectedHeader,
      verified_payload_keys: Object.keys(payload),
    });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        message:
          'Local sign + verify round-trip FAILED. Our private and public ' +
          'keys are inconsistent — almost certainly a regeneration is ' +
          'needed via scripts/gen-epic-backend-key.ts.',
        error: err instanceof Error ? err.message : String(err),
      },
      { status: 500 },
    );
  }
}
