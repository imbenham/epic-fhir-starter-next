// Sample FHIR call using the patient SMART token. Reads the patient's
// own appointments from R4 using the patient context captured during
// the /patient/callback step. Returns 400 if no patient token or no
// patient id is available.

import { getTokens } from '@/lib/integrations/epic/tokenStore';
import { callFhir } from '@/lib/integrations/epic/fhirClient';

export const dynamic = 'force-dynamic';

export async function GET(): Promise<Response> {
  try {
    const patient = getTokens('patient');
    if (!patient) {
      return Response.json(
        {
          ok: false,
          error: 'No patient token yet. Visit /api/integrations/epic/patient/login first.',
        },
        { status: 400 },
      );
    }
    if (!patient.patientId) {
      return Response.json(
        {
          ok: false,
          error:
            'Patient token has no patient context. The launch may not have included a patient id — verify the patient/* scopes include launch/patient.',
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
      path: `/Appointment?patient=${encodeURIComponent(patient.patientId)}&_count=10`,
      token: patient.accessToken,
    });

    return Response.json({
      ok: result.ok,
      fhirStatus: result.status,
      patientId: patient.patientId,
      fhirBody: result.body,
    });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : String(err) },
      { status: 500 },
    );
  }
}
