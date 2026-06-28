// Cookie-backed transient session for the SMART OAuth round-trip. We
// need to remember two values between the /login redirect and the
// /callback that follows it:
//
//   - `state`: random nonce sent in the authorize request, checked in
//     the callback. Defends against CSRF.
//   - `pkceVerifier`: random string sent in the token exchange. Defends
//     against authorization code interception.
//
// These are short-lived (10 min cap), HTTP-only, and audience-scoped so
// the admin and patient flows don't step on each other.
//
// For multi-tenant production, you'd likely move this to a session store
// keyed by user id rather than per-audience cookies — but for a starter
// where each audience represents one in-flight OAuth flow at a time,
// per-audience cookies are simpler.

import { cookies } from 'next/headers';
import {
  calculatePKCECodeChallenge,
  randomPKCECodeVerifier,
  randomState,
} from 'openid-client';
import type { SmartAudience } from './smartConfig';

const COOKIE_PREFIX = 'epic-oauth-';
const MAX_AGE_SECONDS = 600; // 10 min — OAuth round-trip should be much faster

interface SessionData {
  state: string;
  pkceVerifier: string;
  audience: SmartAudience;
}

export interface StartedSession {
  state: string;
  pkceChallenge: string;
}

export async function startSession(audience: SmartAudience): Promise<StartedSession> {
  const state = randomState();
  const pkceVerifier = randomPKCECodeVerifier();
  const pkceChallenge = await calculatePKCECodeChallenge(pkceVerifier);

  const data: SessionData = { state, pkceVerifier, audience };
  const cookieStore = await cookies();
  cookieStore.set({
    name: `${COOKIE_PREFIX}${audience}`,
    value: JSON.stringify(data),
    httpOnly: true,
    // Secure only in production; dev runs on plain http://localhost.
    secure: process.env.NODE_ENV === 'production',
    // 'lax' allows the cookie on the top-level cross-site redirect from
    // Epic. 'strict' would block it and break the flow.
    sameSite: 'lax',
    maxAge: MAX_AGE_SECONDS,
    path: '/',
  });

  return { state, pkceChallenge };
}

export async function readAndClearSession(
  audience: SmartAudience,
): Promise<SessionData | null> {
  const cookieStore = await cookies();
  const cookie = cookieStore.get(`${COOKIE_PREFIX}${audience}`);
  if (!cookie) return null;

  // One-shot: clear the cookie immediately on read so a replay attack
  // against the callback can't reuse the same state/verifier.
  cookieStore.delete(`${COOKIE_PREFIX}${audience}`);

  try {
    return JSON.parse(cookie.value) as SessionData;
  } catch {
    return null;
  }
}
