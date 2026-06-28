# epic-fhir-starter-next

A Next.js (App Router, TypeScript) starter for building third-party apps that integrate with Epic's FHIR sandbox via SMART-on-FHIR. Includes working scaffolding for all three common auth flows:

- **Admin SMART app** (clinical-launched OAuth, `user/*` scopes) — for provider-side reads
- **Patient SMART app** (patient-launched via MyChart, `patient/*` scopes) — for patient-facing flows
- **Backend Services** (JWT-authenticated `client_credentials`, `system/*` scopes) — for unattended sync and write-side operations

…plus the diagnostic endpoints that saved me hours when Epic's "what went wrong" error messages weren't helpful, and a README's worth of gotchas that took a lot longer to figure out than they should have.

This is a starter, not a framework. Fork it, gut the parts you don't need, replace the in-memory token store with something real, and ship.

---

## Quickstart (15-minute path to a working sandbox connection)

```sh
# 1. Install deps
npm install

# 2. Generate a Backend Services keypair
npm run gen-key
# → prints kid, paths to private PEM and JWKS JSON

# 3. Copy the env template and fill in
cp .env.example .env.local

# 4. Tunnel localhost to a public URL so Epic can fetch the JWKS
# (in another terminal — see "Hosting the JWKS" below for alternatives)
ngrok http 3000

# 5. Register apps in Epic's sandbox developer portal
# https://fhir.epic.com/Developer/Apps — see "Registering Epic apps"

# 6. Start the dev server
npm run dev

# 7. Verify Backend Services auth works end-to-end
curl http://localhost:3000/api/integrations/epic/backend/status
# Expect { "ok": true, "expiresInSeconds": ~3600, ... }

# 8. For the SMART user-launched flows:
# Open in browser:
#   http://localhost:3000/api/integrations/epic/admin/login
#   http://localhost:3000/api/integrations/epic/patient/login
# Each redirects to Epic, you authenticate, Epic redirects back to /callback,
# token info is returned as JSON.
```

---

## Architecture: why three Epic apps, not one

Epic's developer portal requires you to register a separate app for each "audience" (launch context + scope set). Each app gets its own client id, scopes, and redirect URI. In this starter's codebase, all three apps run inside one Next.js project but talk to three separate Epic registrations.

- **Admin SMART app** uses `client_secret_post` auth + authorization code + PKCE. Read-only `user/*` scopes for Schedule, Slot, Practitioner, Location, Appointment. Sandbox auth is standalone provider login; production deployments typically EHR-launch from Hyperspace.
- **Patient SMART app** uses the same auth shape as admin but with `patient/*` scopes and `launch/patient`. In the sandbox, the patient authenticates through MyChart-OAuth with one of Epic's preconfigured test patients. Notable: Epic's `patient/*` scopes don't include `Appointment.write` — write-back goes through Backend Services with the patient identity asserted in the call payload.
- **Backend Services** uses `private_key_jwt` auth (we sign a JWT with our private key, Epic verifies against a JWKS URL we publish). `system/*` scopes. Required for any FHIR `$operation` and for unattended (cron-style) sync.

This three-app pattern is how real production third-party Epic integrations are typically structured. The complexity comes from Epic's FHIR API surfacing different operations to different audiences; sharing one app across all three would mean accepting the lowest-common-denominator scope set.

---

## What's in this repo

```
app/api/integrations/epic/
  jwks.json/route.ts                — Serves the public JWKS for Backend Services
  backend/
    status/route.ts                 — End-to-end smoke test of Backend Services auth
    raw-token/route.ts              — Bypass-the-library token request (for debugging)
    jwt-preview/route.ts            — Decode + display the client_assertion JWT we'd send
    verify-self/route.ts            — Local sign-then-verify round-trip (isolates our side from Epic-side)
    sample-call/route.ts            — Sample FHIR call: search Appointments via STU3
  admin/
    login/route.ts                  — Kick off admin SMART OAuth (with PKCE)
    callback/route.ts               — Handle admin OAuth callback, exchange code for tokens
    sample-call/route.ts            — Sample FHIR call using admin token (Practitioner search via R4)
  patient/
    login/route.ts                  — Kick off patient SMART OAuth
    callback/route.ts               — Handle patient OAuth callback, capture patient context
    sample-call/route.ts            — Sample FHIR call: patient's own appointments

lib/integrations/epic/
  backendAuth.ts                    — Backend Services token acquisition + caching
  smartConfig.ts                    — openid-client Configuration for admin/patient SMART apps
  oauthSession.ts                   — Cookie-backed PKCE + state nonce session
  tokenStore.ts                     — In-memory token storage (interface + default impl)
  fhirClient.ts                     — Thin bearer-authed FHIR fetch wrapper

scripts/
  gen-epic-backend-key.ts           — RS384 keypair generator + JWKS emitter

.env.example                        — Template for the three credential bundles
```

---

## Diagnostic endpoints reference

These exist purely to debug the Epic auth flow. They emit JSON — not for production use.

| Endpoint | What it does | When to use |
|---|---|---|
| `GET /api/integrations/epic/jwks.json` | Serves the JWKS Epic fetches | Verify Epic can reach it; check kid matches what's in your JWT header |
| `GET /api/integrations/epic/backend/status` | Acquires (or returns cached) Backend Services token, returns metadata | Routine "is the Backend Services auth chain working?" smoke test |
| `GET /api/integrations/epic/backend/raw-token?scope=...` | Direct token request to Epic bypassing openid-client | When `/status` fails and you want to see Epic's raw response. The `scope` query param lets you iterate on scope syntax without restarting |
| `GET /api/integrations/epic/backend/jwt-preview` | Builds + decodes the client_assertion JWT we'd send | When Epic returns `invalid_client` and you want to verify your JWT claims look right against the spec |
| `GET /api/integrations/epic/backend/verify-self` | Signs a JWT locally and verifies it with the JWKS from disk | Confirm your private/public keys are internally consistent. If this passes and Epic still rejects, the problem is Epic-side |
| `GET /api/integrations/epic/backend/sample-call` | Calls `GET /Appointment` against STU3 with the Backend Services token | End-to-end "does auth → FHIR actually work?" |
| `GET /api/integrations/epic/admin/login` | Redirects to Epic's authorize endpoint for admin SMART | Initiate the admin flow |
| `GET /api/integrations/epic/admin/callback` | Handles the callback from Epic | Epic redirects here automatically after admin auth |
| `GET /api/integrations/epic/admin/sample-call` | Calls `GET /Practitioner` against R4 with the admin token | End-to-end test of the admin flow |
| `GET /api/integrations/epic/patient/login` | Redirects to Epic's authorize for patient SMART (MyChart-OAuth) | Initiate the patient flow |
| `GET /api/integrations/epic/patient/callback` | Handles patient callback, captures patient context | Epic redirects here after MyChart auth |
| `GET /api/integrations/epic/patient/sample-call` | Calls `GET /Appointment?patient=<id>` against R4 | End-to-end test of the patient flow |

---

## Registering Epic apps

Go to https://fhir.epic.com/Developer/Apps and create three non-production apps:

1. **Admin** — Audience: "Clinicians or Administrative Users". Confidential client. Persistent access on. Add the `user/*.read` scopes you want (Schedule, Slot, Practitioner, PractitionerRole, Location, Appointment is a reasonable starter set). Redirect URI: `http://localhost:3000/api/integrations/epic/admin/callback`. Generate the client secret immediately and paste into `.env.local`.

2. **Patient** — Audience: "Patients". Confidential client. Persistent access on. `patient/*.read` scopes (plus `launch/patient`, `openid`, `fhirUser`, `offline_access`). Redirect URI: `http://localhost:3000/api/integrations/epic/patient/callback`. Generate secret.

3. **Backend Services** — Audience: "Backend Systems". JWT auth (no client secret). Add the APIs you want — `Appointment.Search`, `Appointment.read`, etc. Set the "Non-Production JWK Set URL" to your tunneled URL (see next section).

For each app, save and verify Epic doesn't complain about anything. Paste client ids + secrets into `.env.local`. Backend Services also needs `EPIC_BACKEND_KEY_ID` set to the `kid` value `npm run gen-key` printed.

---

## Hosting the JWKS

Epic needs to be able to fetch your JWKS at the URL you registered. From localhost, that requires a tunnel.

**ngrok (most common):**
```sh
ngrok http 3000
# → https://abc123.ngrok-free.app
# Register https://abc123.ngrok-free.app/api/integrations/epic/jwks.json in Epic
```

Free tier rotates the URL every restart — you'll re-register with Epic each time. Paid plan gets you a reserved subdomain. Cloudflared / localtunnel are alternatives.

**Static gist (no tunnel needed for JWKS):**

Since the JWKS is just a public key, you can paste `keys/epic-backend-jwks.json` into a public GitHub Gist and register the raw URL instead. Stable across restarts, no tunnel to babysit. The downside is you can't use the same URL for OAuth callbacks (those still need to land on your dev server).

---

## Gotchas — things that took me hours to figure out

### 1. `invalid_client` covers a lot of failure modes

Epic returns this for: JWT signature can't be verified, requested scope isn't in the granted-scopes list (would be `invalid_scope` in most OAuth servers), JWKS cached as unreachable from an earlier validation attempt. Most useful triage path: hit `/verify-self` first to confirm your keys are internally consistent; if that passes, the problem is Epic-side (JWKS cache stale, app activation pending, scope mismatch).

### 2. ngrok free tier rotates the URL on every restart

Means JWKS URL changes in Epic's app config every time. Either pay for a reserved subdomain ($5–10/mo), switch to `cloudflared`, or host the JWKS as a static file (public gist) since it only changes on key rotation. The OAuth callback URLs are harder to host statically — they have to point at the running app — so a "static gist for JWKS + tunneled callbacks" hybrid is the sweet spot during dev.

### 3. Epic's JWKS-validation cache has a long TTL on failure

When the initial JWKS-URL save in Epic returns a fetch failure (404, 502, etc.), Epic caches the negative result for hours or more. Subsequent successful fetches at the same URL don't necessarily clear that cache promptly. Documented workarounds (cache-bust the URL with a query string, double-save, app re-registration) sometimes work; in at least one case, "wait overnight" was the only fix that succeeded. When debugging `invalid_client` after a JWKS-URL fix, if everything else checks out, just letting it sit for some hours is worth trying before going nuclear.

### 4. Epic returns `null` in `error_description`

Even when an error code is present. Don't expect a human-readable string from the error response. The `error` code (`invalid_client`, etc.) is what you get; meaningful diagnosis usually comes from comparing what you sent against what Epic's docs say to send.

### 5. openid-client's default error message is unhelpfully generic

For OAuth errors, openid-client throws `Error('server responded with an error in the response body')` — useless on its own. The structured detail lives on the thrown error's `error` / `error_description` / `cause` / `status` properties (it's `ResponseBodyError` from `oauth4webapi` underneath). The status endpoint in this starter unwraps those properties for you — pattern worth copying.

### 6. SMART scope syntax: v1 vs v2, CRUDS vs $operations

Epic's app config UI shows granted scopes as operations (e.g. `Appointment.$book (STU3)`, `Appointment.Search (STU3)`). The OAuth request uses *SMART* scope strings, not operation names. Two SMART versions are supported (since Epic's August 2024 release):

- **SMART v1**: `system/Appointment.read`, `system/Appointment.write` — coarse-grained, two actions.
- **SMART v2**: `system/Appointment.c`, `.r`, `.u`, `.d`, `.s` — granular CRUDS.

**Empirical finding:** CRUDS scopes map to standard FHIR REST interactions (Create/Read/Update/Delete/Search), but FHIR `$operations` like `$book` and `$find` are NOT standard interactions and don't appear reachable via `.c` and `.r`. Requesting `system/Appointment.c system/Appointment.r system/Appointment.s` against an app granted `$book + $find + Search` resulted in Epic returning ONLY `system/Appointment.s` in the granted scope set. The right scope syntax for `$operations` is unclear from Epic's public docs — possibly the literal operation name, possibly Epic-proprietary, possibly only available via SMART v1 syntax for the operation case. **Test with the `raw-token` endpoint's `?scope=` override before committing scope strings to env.**

Epic returns the granted scopes in the token endpoint's `scope` response parameter — always sanity-check that against the requested set. A token can come back successful with a *smaller* scope set than requested.

### 7. Epic Cadence subsumes most "third-party scheduler" value propositions

If your goal is to build a smarter scheduling layer on top of Epic for Epic-using clinics: read Epic's `Appointment.$find` docs carefully before you build. Epic Cadence (their native scheduling system) already does customer-configured visit-type-to-slot mapping, provider qualification matching, double-booking rules, room/equipment constraints. The `$find` operation routes a booking request through those rules and returns single non-overlapping pre-filtered slots. Third-party apps are intended as UX wrappers, not as optimization layers; there's no architectural slot to insert your own scheduling brain.

This doesn't kill all third-party Epic integration use cases — read-only reporting, decision support, audit tooling, cross-EHR aggregation, and integration with non-Epic vendors all stay viable. Just don't fall in love with "we'll build a better scheduler on top of Epic" without checking whether `$find` already does what you'd build.

### 8. JWKS validation has separate caches for "validate at save" vs "verify at token request"

These two operations can use independent caches with independent TTLs. A successful re-fetch on save doesn't always translate to successful verification at token time. The `verify-self` endpoint exists specifically to rule out your side of this; if it passes and tokens still fail, you're in the Epic-side cache zone.

### 9. CRUDS scope letters are individual, not abbreviations

`system/Appointment.crus` means create + read + update + search (4 scopes). Each letter is independent. Some servers parse them as a set; some parse them as a bitmask. Verify behavior on your specific server before assuming.

### 10. Backend Services FHIR endpoint version matters

Epic's `Appointment.$find` and `Appointment.$book` are STU3-only on Epic's open FHIR API as of this writing — there are no R4 equivalents. Your Backend Services app's FHIR base URL should be `.../api/FHIR/STU3` if you need those operations. Standard read interactions (Search, Read) are available in both R4 and STU3.

---

## What's NOT in this starter (and what to do about it)

- **Real token storage.** `lib/integrations/epic/tokenStore.ts` is in-memory. Process restart drops everything. Swap for a DB-backed store keyed by `(audience, tenant_id, user_id)` for any real use.
- **Automatic refresh.** Tokens expire (typically 60 min); the starter doesn't refresh them. The pattern: on a 401 from a FHIR call, if a refresh token exists, hit `refreshTokenGrant` from openid-client and retry. Wrap your FHIR client with this.
- **Multi-tenant scoping.** Everything assumes one set of credentials. Real apps would key tokens, configs, and JWKS URLs by tenant.
- **Production-grade JWKS hosting.** ngrok / static gist are fine for dev. Production wants a stable URL at your own domain.
- **A UI.** This is an API-only starter. You probably want pages that initiate flows, show status, surface errors. Build them on top.
- **CSRF protection beyond the OAuth state nonce.** The OAuth state parameter defends OAuth; other state-changing endpoints in your app need their own protection.

---

## Why these design choices

- **openid-client over hand-rolling OAuth.** Saves you from re-implementing PKCE state machines, refresh logic, error parsing. The library is well-maintained and protocol-correct. Use it for the OAuth protocol mechanics; write your own code for the SMART / FHIR domain-specific logic.
- **jose for JWT/JWKS work.** Same vendor as openid-client, modern API, handles RSA + EC keys cleanly.
- **App Router + Route Handlers (not Pages API).** OAuth callbacks are non-rendering server endpoints — exactly what Route Handlers are for. Stays in idiomatic Next.js 14+.
- **In-memory token store with a clear interface.** Cheapest possible "works out of the box" without making the swap-in for production hard.
- **Diagnostic endpoints over CLI scripts.** Faster to iterate on (hot-reload picks up changes), easier to share with someone debugging your sandbox setup.

---

## License

MIT. Fork it, modify it, ship it, sell it. No warranty.

If you find a gotcha I didn't catch, PRs welcome — the gotchas section is the part with the highest leverage on saving the next person hours.
