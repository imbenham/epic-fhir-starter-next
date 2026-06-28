// Sample FHIR call using the admin SMART token. Reads from the in-memory
// token store populated by /admin/callback after a successful OAuth
// round-trip; returns 400 if there's no admin token (run /admin/login
// first).
//
// Hits R4. The default admin scopes in .env.example include
// user/Practitioner.read, so this search should succeed.

import { getTokens } from '@/lib/integrations/epic/tokenStore';
import { callFhir } from '@/lib/integrations/epic/fhirClient';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    const admin = getTokens('admin');
    if (!admin) {
      return Response.json(
        {
          ok: false,
          error: 'No admin token yet. Visit /api/integrations/epic/admin/login first.',
        },
        { status: 400 },
      );
    }

    const baseUrl = process.env.EPIC_FHIR_BASE_URL_R4;
    if (!baseUrl) {
      throw new Error('EPIC_FHIR_BASE_URL_R4 is not set in env');
    }

    const result = await callFhir({
      baseUrl,
      path: '/Practitioner?_count=5',
      token: admin.accessToken,
    });

    return Response.json({
      ok: result.ok,
      fhirStatus: result.status,
      fhirBody: result.body,
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
