// Kick off the admin SMART OAuth flow. Generates PKCE + state, stores
// them in a short-lived cookie, then redirects the user to Epic's
// authorize endpoint. Epic will redirect back to /admin/callback after
// the user authenticates.

import { buildAuthorizationUrl } from 'openid-client';
import {
  getSmartOIDCConfig,
  loadSmartAppConfig,
} from '@/lib/integrations/epic/smartConfig';
import { startSession } from '@/lib/integrations/epic/oauthSession';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    const config = getSmartOIDCConfig('admin');
    const cfg = loadSmartAppConfig('admin');
    const { state, pkceChallenge } = await startSession('admin');

    const url = buildAuthorizationUrl(config, {
      response_type: 'code',
      redirect_uri: cfg.redirectUri,
      scope: cfg.scopes,
      state,
      code_challenge: pkceChallenge,
      code_challenge_method: 'S256',
      // SMART-on-FHIR also expects an `aud` parameter pointing at the
      // FHIR base — Epic uses this to disambiguate which tenant/version
      // the auth is for. Admin app reads R4 resources.
      aud: process.env.EPIC_FHIR_BASE_URL_R4 ?? '',
    });

    return Response.redirect(url.toString());
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
