// Public endpoint that publishes the JSON Web Key Set for Epic Backend
// Services. Epic fetches this URL when it needs to verify the signature
// on a JWT sent to its token endpoint as the `client_assertion`
// parameter of the client_credentials grant.
//
// Contents: only the PUBLIC half of the keypair. The private key stays
// at keys/epic-backend-private.pem and never leaves the server.
//
// Hosting: in dev, this endpoint is on localhost and not reachable from
// Epic. Use ngrok (or cloudflared) to tunnel a public https URL to the
// dev server, then register that URL in the Backend Services app
// config's "Non-Production JWK Set URL" field. Once you deploy to a
// public host (Vercel, etc.) the deployed URL takes over.
//
// Key rotation: re-run `npx tsx scripts/gen-epic-backend-key.ts` to mint
// a new pair. Epic re-fetches this endpoint periodically (or when a
// verification fails), so the new key takes effect without a redeploy.
// To support overlap during rotation, the JWKS document can hold multiple
// keys at once — Epic picks the one whose `kid` matches the JWT header.

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// The route does no rendering — cache it aggressively at the edge and
// rely on revalidate-on-rotation. Five minutes is plenty.
export const dynamic = 'force-static';
export const revalidate = 300;

export async function GET(): Promise<Response> {
  const jwksPath = join(process.cwd(), 'keys', 'epic-backend-jwks.json');
  const body = await readFile(jwksPath, 'utf-8');
  return new Response(body, {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, max-age=300, must-revalidate',
    },
  });
}
