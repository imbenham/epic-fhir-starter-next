// Build openid-client Configuration objects for SMART user-launched
// OAuth flows (admin or patient). Each app type pulls its credentials
// from env vars under a shared prefix convention:
//   admin  →  EPIC_ADMIN_*
//   patient → EPIC_PATIENT_*
//
// Backend Services has its own helper at backendAuth.ts — it uses a
// different auth method (private_key_jwt instead of client_secret_post)
// and a different grant flow (client_credentials instead of
// authorization_code), so sharing this configuration didn't pay off.

import { Configuration, ClientSecretPost } from 'openid-client';

export type SmartAudience = 'admin' | 'patient';

export interface SmartAppConfig {
  audience: SmartAudience;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string;
  authorizeEndpoint: string;
  tokenEndpoint: string;
}

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v || v.startsWith('replace-me-')) {
    throw new Error(`${name} is not set in env. Check .env.local against .env.example.`);
  }
  return v;
}

const PREFIX_BY_AUDIENCE: Record<SmartAudience, string> = {
  admin: 'EPIC_ADMIN_',
  patient: 'EPIC_PATIENT_',
};

export function loadSmartAppConfig(audience: SmartAudience): SmartAppConfig {
  const prefix = PREFIX_BY_AUDIENCE[audience];
  return {
    audience,
    clientId: requireEnv(`${prefix}CLIENT_ID`),
    clientSecret: requireEnv(`${prefix}CLIENT_SECRET`),
    redirectUri: requireEnv(`${prefix}REDIRECT_URI`),
    scopes: requireEnv(`${prefix}OAUTH_SCOPES`),
    authorizeEndpoint: requireEnv('EPIC_AUTHORIZE_ENDPOINT'),
    tokenEndpoint: requireEnv('EPIC_TOKEN_ENDPOINT'),
  };
}

// Cached per audience to avoid rebuilding on every request.
const cachedConfigs: Partial<Record<SmartAudience, Configuration>> = {};

export function getSmartOIDCConfig(audience: SmartAudience): Configuration {
  const cached = cachedConfigs[audience];
  if (cached) return cached;

  const cfg = loadSmartAppConfig(audience);

  // Manual server metadata — no OIDC discovery needed since the endpoints
  // are pinned in env. The `issuer` field is required by the type but
  // isn't load-bearing for the authorization code grant; the token
  // endpoint and authorize endpoint are what matter.
  const config = new Configuration(
    {
      issuer: cfg.tokenEndpoint,
      authorization_endpoint: cfg.authorizeEndpoint,
      token_endpoint: cfg.tokenEndpoint,
    },
    cfg.clientId,
    { token_endpoint_auth_method: 'client_secret_post' },
    ClientSecretPost(cfg.clientSecret),
  );

  cachedConfigs[audience] = config;
  return config;
}
