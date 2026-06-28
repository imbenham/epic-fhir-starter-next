// Backend Services token acquisition for Epic. Implements the
// SMART Backend Services profile (`private_key_jwt` client authentication
// against the OAuth `client_credentials` grant) on top of openid-client's
// protocol machinery.
//
// Caching: tokens are kept in module-level state, valid until just
// before their `expires_in`. This is per-process and per-deploy — fine
// for a starter where there's one server instance. For multi-tenant
// production, persist token state in a database keyed by (audience,
// scope-set, tenant-id) and swap this module for a DB-backed equivalent.
//
// HMR note: Next.js dev hot-reload can wipe module state on file
// changes. That's harmless; the cache is an optimization, not
// correctness. Worst case we re-fetch from Epic on the next call.

import {
  Configuration,
  PrivateKeyJwt,
  clientCredentialsGrant,
} from 'openid-client';
import { importPKCS8 } from 'jose';
import { readFile } from 'node:fs/promises';
import { join, isAbsolute } from 'node:path';

interface CachedToken {
  accessToken: string;
  expiresAt: number;
  grantedScopes: string;
}

let cachedConfig: Configuration | null = null;
let cachedToken: CachedToken | null = null;

// Treat the token as expired this many ms before its actual `expires_in`
// so we never race the token endpoint's clock. Epic's tokens are
// typically 60 minutes; 30s of cushion is plenty.
const EXPIRY_CUSHION_MS = 30_000;

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.startsWith('replace-me-')) {
    throw new Error(
      `${name} is not set in env. Check .env.local against .env.example.`,
    );
  }
  return v;
}

async function loadPrivateKey(): Promise<CryptoKey> {
  const configured = requireEnv('EPIC_BACKEND_PRIVATE_KEY_PATH');
  const fullPath = isAbsolute(configured)
    ? configured
    : join(process.cwd(), configured);
  const pem = await readFile(fullPath, 'utf-8');
  // PKCS8 PEM → CryptoKey. Algorithm must match what was published in
  // the JWKS (RS384). If you rotate to ES384, change both ends.
  return importPKCS8(pem, 'RS384', { extractable: true });
}

async function getConfig(): Promise<Configuration> {
  if (cachedConfig) return cachedConfig;

  const clientId = requireEnv('EPIC_BACKEND_CLIENT_ID');
  const tokenEndpoint = requireEnv('EPIC_TOKEN_ENDPOINT');
  const kid = requireEnv('EPIC_BACKEND_KEY_ID');
  const privateKey = await loadPrivateKey();

  // Manual server metadata — no OIDC discovery needed for the backend
  // services grant since the token endpoint URL is already in env. The
  // `issuer` field is required by the type but isn't used by
  // clientCredentialsGrant; passing the token endpoint URL satisfies
  // the constraint without affecting behavior.
  cachedConfig = new Configuration(
    {
      issuer: tokenEndpoint,
      token_endpoint: tokenEndpoint,
    },
    clientId,
    { token_endpoint_auth_method: 'private_key_jwt' },
    PrivateKeyJwt({ key: privateKey, kid }),
  );

  return cachedConfig;
}

// Returns a valid Backend Services access token, fetching a new one
// from Epic's token endpoint if the cached one is missing or near
// expiry. Throws on env misconfiguration or a non-2xx response from
// Epic — caller should surface the message for debugging.
export async function getBackendAccessToken(): Promise<string> {
  if (cachedToken && cachedToken.expiresAt > Date.now() + EXPIRY_CUSHION_MS) {
    return cachedToken.accessToken;
  }

  const config = await getConfig();
  const scope = requireEnv('EPIC_BACKEND_OAUTH_SCOPES');

  const response = await clientCredentialsGrant(config, { scope });

  cachedToken = {
    accessToken: response.access_token,
    expiresAt: Date.now() + (response.expires_in ?? 3600) * 1000,
    grantedScopes: response.scope ?? '',
  };

  return cachedToken.accessToken;
}

// Metadata about the cached token without exposing the token itself.
// Useful for status endpoints — verifies the auth flow works end-to-end
// without printing a sensitive bearer token in plaintext.
export interface BackendTokenStatus {
  acquired: true;
  expiresInSeconds: number;
  grantedScopes: string;
  tokenPreview: string;
}

export async function describeBackendToken(): Promise<BackendTokenStatus> {
  const token = await getBackendAccessToken();
  if (!cachedToken) {
    throw new Error('Token cache unexpectedly empty after acquisition');
  }
  const expiresInSeconds = Math.max(
    0,
    Math.floor((cachedToken.expiresAt - Date.now()) / 1000),
  );
  return {
    acquired: true,
    expiresInSeconds,
    grantedScopes: cachedToken.grantedScopes,
    tokenPreview: `${token.slice(0, 20)}…${token.slice(-4)}`,
  };
}
