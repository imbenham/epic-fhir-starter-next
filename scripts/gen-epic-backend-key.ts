// One-off script: generate the RSA keypair used to sign JWTs for Epic's
// Backend Services token endpoint, plus the JWKS document that publishes
// the matching public key for Epic's verifier to fetch.
//
// Outputs:
//   keys/epic-backend-private.pem  — PKCS8 PEM. Stays on the server.
//   keys/epic-backend-jwks.json    — JSON Web Key Set. Hosted publicly at
//                                    the URL we register with Epic.
//
// Run with `npx tsx scripts/gen-epic-backend-key.ts`. Re-running rotates
// the key; the old private key + JWKS are overwritten. After rotation,
// update Epic's app config to point at the new JWKS URL (or keep both
// keys in the JWKS during a transition window).
//
// Algorithm: RS384 with a 2048-bit RSA key. Both RS384 and ES384 are
// valid for SMART Backend Services; RS384 is simpler tooling and
// universally supported. Epic accepts either.

import { generateKeyPair, exportPKCS8, exportJWK, type JWK } from 'jose';
import { writeFile, mkdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';

const ALG = 'RS384';
const MODULUS_LENGTH = 2048;

async function main(): Promise<void> {
  const kid = randomUUID();
  const { publicKey, privateKey } = await generateKeyPair(ALG, {
    modulusLength: MODULUS_LENGTH,
    extractable: true,
  });

  const privatePem = await exportPKCS8(privateKey);
  const publicJwk: JWK = await exportJWK(publicKey);
  // Annotate the JWK so verifiers can pick the right key + algorithm.
  publicJwk.alg = ALG;
  publicJwk.kid = kid;
  publicJwk.use = 'sig';

  const jwks = { keys: [publicJwk] };

  const keysDir = join(process.cwd(), 'keys');
  await mkdir(keysDir, { recursive: true });

  const privatePath = join(keysDir, 'epic-backend-private.pem');
  const jwksPath = join(keysDir, 'epic-backend-jwks.json');

  await writeFile(privatePath, privatePem);
  await writeFile(jwksPath, JSON.stringify(jwks, null, 2) + '\n');

  console.log('Generated Epic Backend Services keypair.');
  console.log(`  Algorithm: ${ALG}`);
  console.log(`  Key ID:    ${kid}`);
  console.log(`  Private:   ${privatePath}`);
  console.log(`  JWKS:      ${jwksPath}`);
  console.log();
  console.log('Next steps:');
  console.log(`  1. Set EPIC_BACKEND_KEY_ID=${kid} in .env.local`);
  console.log('  2. Host keys/epic-backend-jwks.json at a URL Epic can fetch (ngrok during dev).');
  console.log('  3. Register that URL in the Backend Services app config (Non-Production JWK Set URL).');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
