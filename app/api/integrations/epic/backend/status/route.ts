// Smoke-test endpoint for the Backend Services auth flow. Hits
// describeBackendToken which forces a token acquisition (or returns the
// cached one), and reports just enough metadata to know the flow works
// without exposing the bearer token itself.
//
// A successful response means:
//   - Our private key signs JWTs correctly
//   - Epic accepted the client_assertion (Epic must have fetched the
//     published JWKS to verify the signature)
//   - The configured scopes were granted
//   - Token caching works
//
// A failure response usually means one of:
//   - Env misconfiguration (clear error message)
//   - JWKS URL not reachable from Epic (key verification failure)
//   - Algorithm mismatch (we sign RS384; Epic's JWKS expects RS384)
//   - Client id or scope misconfiguration in Epic's app config
//   - Expired sandbox client secret / kid
//
// Not for production. This is a debugging surface.

import { describeBackendToken } from '@/lib/integrations/epic/backendAuth';

export const dynamic = 'force-dynamic';

// openid-client's ResponseBodyError surfaces the OAuth-style error code
// + description from the token endpoint's JSON body. Duck-typing the
// fields avoids a direct import from oauth4webapi's internals while
// still extracting the useful detail. The bare `err.message` from
// openid-client is unhelpfully generic ("server responded with an
// error in the response body") for OAuth errors — without unwrapping
// you can't tell whether the failure was invalid_client, invalid_grant,
// invalid_scope, etc.
interface OAuthErrorShape {
  error?: unknown;
  error_description?: unknown;
  status?: unknown;
  cause?: unknown;
}

function extractError(err: unknown): Record<string, unknown> {
  if (!(err instanceof Error)) return { error: String(err) };
  const shape = err as Error & OAuthErrorShape;
  const out: Record<string, unknown> = { error: err.message };
  if (typeof shape.error === 'string') out.oauth_error = shape.error;
  if (typeof shape.error_description === 'string') {
    out.oauth_error_description = shape.error_description;
  }
  if (typeof shape.status === 'number') out.status = shape.status;
  if (shape.cause && typeof shape.cause === 'object') out.cause = shape.cause;
  return out;
}

export async function GET(): Promise<Response> {
  try {
    const status = await describeBackendToken();
    return Response.json({ ok: true, ...status });
  } catch (err) {
    return Response.json(
      { ok: false, ...extractError(err) },
      { status: 500 },
    );
  }
}
