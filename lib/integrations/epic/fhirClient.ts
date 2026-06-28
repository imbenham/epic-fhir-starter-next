// Thin authenticated FHIR fetch wrapper. Accepts any access token (so
// it doesn't care which auth flow produced it) and returns a normalized
// {ok, status, body} so callers don't have to repeat status-checking
// boilerplate.
//
// Deliberately small — for a starter, the value is in making the
// request shape obvious rather than in covering every FHIR interaction.
// Production apps will likely want:
//   - automatic token refresh on 401
//   - retry/backoff on 5xx
//   - structured FHIR Bundle parsing (often paginated)
//   - request/response logging gated by a debug flag

export interface FhirCallOptions {
  baseUrl: string;
  path: string; // include leading slash, e.g. '/Practitioner?_count=5'
  token: string;
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: BodyInit;
  headers?: Record<string, string>;
}

export interface FhirCallResult {
  ok: boolean;
  status: number;
  body: unknown;
}

export async function callFhir(opts: FhirCallOptions): Promise<FhirCallResult> {
  const response = await fetch(`${opts.baseUrl}${opts.path}`, {
    method: opts.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${opts.token}`,
      Accept: 'application/fhir+json',
      ...(opts.headers ?? {}),
    },
    body: opts.body,
  });

  const text = await response.text();
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }

  return { ok: response.ok, status: response.status, body };
}
