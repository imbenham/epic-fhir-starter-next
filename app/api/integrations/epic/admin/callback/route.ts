// Admin SMART OAuth callback. Epic redirects the user here after
// authentication with `code` and `state` in the query string. We
// validate the state, exchange the code for tokens (using PKCE +
// client_secret_post), persist the tokens, and respond with a small
// JSON status payload.
//
// Note: a production app would typically redirect the user to a
// landing page after the token exchange rather than rendering JSON.
// The JSON response here is purely diagnostic — easy to verify the
// flow worked end-to-end.

import { authorizationCodeGrant } from 'openid-client';
import { getSmartOIDCConfig } from '@/lib/integrations/epic/smartConfig';
import { readAndClearSession } from '@/lib/integrations/epic/oauthSession';
import { saveTokens } from '@/lib/integrations/epic/tokenStore';

export const dynamic = 'force-dynamic';

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await readAndClearSession('admin');
    if (!session) {
      return Response.json(
        {
          ok: false,
          error: 'No in-flight admin session. Start the flow at /api/integrations/epic/admin/login.',
        },
        { status: 400 },
      );
    }

    const config = getSmartOIDCConfig('admin');
    const tokens = await authorizationCodeGrant(config, new URL(request.url), {
      expectedState: session.state,
      pkceCodeVerifier: session.pkceVerifier,
    });

    const expiresAt = Date.now() + (tokens.expires_in ?? 3600) * 1000;
    saveTokens('admin', {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt,
      grantedScopes: tokens.scope,
    });

    return Response.json({
      ok: true,
      audience: 'admin',
      grantedScopes: tokens.scope,
      expiresInSeconds: Math.floor((expiresAt - Date.now()) / 1000),
      tokenPreview: `${tokens.access_token.slice(0, 20)}…${tokens.access_token.slice(-4)}`,
      hasRefreshToken: Boolean(tokens.refresh_token),
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
