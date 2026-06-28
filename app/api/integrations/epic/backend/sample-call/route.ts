// Sample FHIR call via Backend Services. Proves the full auth chain
// works end-to-end: getBackendAccessToken → bearer-authed FHIR request
// → parseable response.
//
// This hits STU3 because Epic's Backend Services-callable scheduling
// resources (Appointment search) sit on the STU3 endpoint. The default
// scopes in .env.example include system/Appointment.s, so a vanilla
// setup should return an (empty or non-empty) Bundle of Appointments.

import { getBackendAccessToken } from '@/lib/integrations/epic/backendAuth';
import { callFhir } from '@/lib/integrations/epic/fhirClient';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    const baseUrl = process.env.EPIC_FHIR_BASE_URL_STU3;
    if (!baseUrl) {
      throw new Error('EPIC_FHIR_BASE_URL_STU3 is not set in env');
    }

    const token = await getBackendAccessToken();
    const result = await callFhir({
      baseUrl,
      path: '/Appointment?_count=5',
      token,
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
