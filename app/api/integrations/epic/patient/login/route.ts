// Kick off the patient SMART OAuth flow. Same shape as admin/login but
// uses the patient client credentials and includes `launch/patient` in
// the requested scopes (already in env). Epic will route the user
// through MyChart-OAuth and return them to /patient/callback.

import { buildAuthorizationUrl } from 'openid-client';
import {
  getSmartOIDCConfig,
  loadSmartAppConfig,
} from '@/lib/integrations/epic/smartConfig';
import { startSession } from '@/lib/integrations/epic/oauthSession';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    const config = getSmartOIDCConfig('patient');
    const cfg = loadSmartAppConfig('patient');
    const { state, pkceChallenge } = await startSession('patient');

    const url = buildAuthorizationUrl(config, {
      response_type: 'code',
      redirect_uri: cfg.redirectUri,
      scope: cfg.scopes,
      state,
      code_challenge: pkceChallenge,
      code_challenge_method: 'S256',
      // Patient app reads R4 resources (Appointment, Slot, etc.) for
      // the patient's own data.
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
