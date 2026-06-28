// Patient SMART OAuth callback. Same shape as admin/callback. Epic's
// patient launch context usually includes a `patient` parameter (the
// FHIR id of the authenticated patient) — we surface it on the token
// response so the rest of the app can use it for patient-context FHIR
// calls without re-decoding the access token.

import { authorizationCodeGrant } from 'openid-client';
import { getSmartOIDCConfig } from '@/lib/integrations/epic/smartConfig';
import { readAndClearSession } from '@/lib/integrations/epic/oauthSession';
import { saveTokens } from '@/lib/integrations/epic/tokenStore';

export const dynamic = 'force-dynamic';

interface TokenResponseExtras {
  patient?: string;
}

export async function GET(request: Request): Promise<Response> {
  try {
    const session = await readAndClearSession('patient');
    if (!session) {
      return Response.json(
        {
          ok: false,
          error: 'No in-flight patient session. Start the flow at /api/integrations/epic/patient/login.',
        },
        { status: 400 },
      );
    }

    const config = getSmartOIDCConfig('patient');
    const tokens = await authorizationCodeGrant(config, new URL(request.url), {
      expectedState: session.state,
      pkceCodeVerifier: session.pkceVerifier,
    });

    // SMART launch contexts surface the patient id alongside the token
    // response. openid-client passes additional fields through as `extras`.
    const extras = tokens as unknown as TokenResponseExtras;
    const patientId = extras.patient;

    const expiresAt = Date.now() + (tokens.expires_in ?? 3600) * 1000;
    saveTokens('patient', {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token,
      expiresAt,
      grantedScopes: tokens.scope,
      patientId,
    });

    return Response.json({
      ok: true,
      audience: 'patient',
      grantedScopes: tokens.scope,
      expiresInSeconds: Math.floor((expiresAt - Date.now()) / 1000),
      tokenPreview: `${tokens.access_token.slice(0, 20)}…${tokens.access_token.slice(-4)}`,
      hasRefreshToken: Boolean(tokens.refresh_token),
      patientId: patientId ?? null,
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
