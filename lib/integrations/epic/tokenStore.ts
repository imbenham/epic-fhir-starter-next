// Token storage abstraction for SMART user-launched flows. The starter
// ships with a module-level in-memory implementation — sufficient to
// prove the OAuth round-trip works, but obviously wrong for any real
// deployment (process restart loses tokens; doesn't scale across
// instances).
//
// Production swap-ins (depending on app shape):
//   - Single-user / single-instance: file-backed JSON cache.
//   - Per-user, single-tenant: DB table keyed by (user_id, audience).
//   - Multi-tenant SaaS: encrypted row in a tokens table keyed by
//     (org_id, user_id, audience), with periodic rotation.
//
// Whatever you swap in, keep the same interface (saveTokens, getTokens,
// clearTokens) and the route handlers won't need to change.

import type { SmartAudience } from './smartConfig';

export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  grantedScopes?: string;
  // Epic-issued patient id (when the audience was 'patient' and the
  // launch context included it). Useful for downstream FHIR calls
  // that need a patient context.
  patientId?: string;
}

const tokens = new Map<SmartAudience, StoredTokens>();

export function saveTokens(audience: SmartAudience, t: StoredTokens): void {
  tokens.set(audience, t);
}

export function getTokens(audience: SmartAudience): StoredTokens | undefined {
  return tokens.get(audience);
}

export function clearTokens(audience: SmartAudience): void {
  tokens.delete(audience);
}
