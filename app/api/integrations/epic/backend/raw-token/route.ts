// Diagnostic endpoint: hit Epic's token endpoint directly (bypassing
// openid-client) so we can see the raw response body + headers. The
// generic `invalid_client` error string from openid-client doesn't tell
// us what's actually wrong — Epic sometimes includes more detail in the
// response body, headers, or trace IDs that the library swallows.
//
// Not for production. Returns the full Epic response payload.
//
// Scope can be overridden via `?scope=...` query param. Pass empty
// (`?scope=`) to test the no-scope variant. Useful for iterating on
// scope syntax during initial setup without restarting the dev server.

import { SignJWT, importPKCS8 } from 'jose';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { isAbsolute, join } from 'node:path';

export const dynamic = 'force-dynamic';

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.startsWith('replace-me-')) throw new Error(`${name} not set`);
  return v;
}

export async function GET(request: Request): Promise<Response> {
  try {
    const clientId = requireEnv('EPIC_BACKEND_CLIENT_ID');
    const tokenEndpoint = requireEnv('EPIC_TOKEN_ENDPOINT');
    const kid = requireEnv('EPIC_BACKEND_KEY_ID');
    const pemPath = requireEnv('EPIC_BACKEND_PRIVATE_KEY_PATH');

    const url = new URL(request.url);
    const scopeOverride = url.searchParams.get('scope');
    const scope =
      scopeOverride !== null
        ? scopeOverride
        : requireEnv('EPIC_BACKEND_OAUTH_SCOPES');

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

    const bodyParams: Record<string, string> = {
      grant_type: 'client_credentials',
      client_assertion_type:
        'urn:ietf:params:oauth:client-assertion-type:jwt-bearer',
      client_assertion: jwt,
    };
    // Only include scope if non-empty — sending `scope=` (empty value)
    // is different from omitting the parameter entirely, and some
    // servers care which one you do.
    if (scope) bodyParams.scope = scope;
    const body = new URLSearchParams(bodyParams);

    const epicResponse = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });

    const responseHeaders: Record<string, string> = {};
    epicResponse.headers.forEach((v, k) => {
      responseHeaders[k] = v;
    });
    const responseBody = await epicResponse.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(responseBody);
    } catch {
      parsed = null;
    }

    return Response.json({
      ok: epicResponse.ok,
      request: {
        url: tokenEndpoint,
        grant_type: 'client_credentials',
        client_assertion_jwt_preview: `${jwt.slice(0, 60)}…${jwt.slice(-20)}`,
        scope,
      },
      response: {
        status: epicResponse.status,
        statusText: epicResponse.statusText,
        headers: responseHeaders,
        body: parsed ?? responseBody,
      },
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
