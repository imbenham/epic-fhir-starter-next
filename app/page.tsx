// Default landing page — points visitors at the diagnostic endpoints
// rather than the Next.js Vercel splash. Replace with whatever UI your
// app actually needs.

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-6 py-16 font-sans">
      <h1 className="text-3xl font-semibold tracking-tight">
        epic-fhir-starter-next
      </h1>
      <p className="mt-3 text-zinc-600 dark:text-zinc-400">
        A Next.js + TypeScript starter for SMART-on-FHIR integrations against
        Epic. See the <code className="rounded bg-zinc-100 px-1.5 py-0.5 text-sm dark:bg-zinc-800">README.md</code> for setup, the gotchas section, and architecture notes.
      </p>

      <h2 className="mt-12 text-xl font-semibold">Diagnostic endpoints</h2>
      <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
        These return JSON. Use them to verify each auth flow works end-to-end
        before building UI on top.
      </p>

      <section className="mt-6 space-y-6">
        <Group title="Backend Services (JWT auth)">
          <Endpoint
            href="/api/integrations/epic/jwks.json"
            label="JWKS Epic fetches to verify our signatures"
          />
          <Endpoint
            href="/api/integrations/epic/backend/status"
            label="Smoke-test the Backend Services token flow"
          />
          <Endpoint
            href="/api/integrations/epic/backend/raw-token"
            label="Hit Epic's token endpoint directly (bypass openid-client). Try ?scope= to override"
          />
          <Endpoint
            href="/api/integrations/epic/backend/jwt-preview"
            label="Decode the client_assertion JWT we'd send"
          />
          <Endpoint
            href="/api/integrations/epic/backend/verify-self"
            label="Local sign+verify round-trip (rules out our side as the problem)"
          />
          <Endpoint
            href="/api/integrations/epic/backend/sample-call"
            label="Sample FHIR call: search Appointment via STU3"
          />
        </Group>

        <Group title="Admin SMART (user-launched)">
          <Endpoint
            href="/api/integrations/epic/admin/login"
            label="Start the admin SMART OAuth flow (redirects to Epic)"
          />
          <Endpoint
            href="/api/integrations/epic/admin/sample-call"
            label="Sample FHIR call: Practitioner search via R4 using stored admin token"
          />
        </Group>

        <Group title="Patient SMART (MyChart-launched)">
          <Endpoint
            href="/api/integrations/epic/patient/login"
            label="Start the patient SMART OAuth flow (redirects to MyChart)"
          />
          <Endpoint
            href="/api/integrations/epic/patient/sample-call"
            label="Sample FHIR call: patient's own appointments via R4"
          />
        </Group>
      </section>
    </main>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold uppercase tracking-wider text-zinc-500">
        {title}
      </h3>
      <ul className="space-y-2">{children}</ul>
    </div>
  );
}

function Endpoint({ href, label }: { href: string; label: string }) {
  return (
    <li className="flex flex-col gap-1 rounded border border-zinc-200 p-3 dark:border-zinc-800">
      <a
        href={href}
        className="font-mono text-sm text-blue-700 hover:underline dark:text-blue-400"
      >
        {href}
      </a>
      <span className="text-sm text-zinc-600 dark:text-zinc-400">{label}</span>
    </li>
  );
}
