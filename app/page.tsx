import Link from "next/link";
import { ComplianceNote } from "@/components/compliance-note";
import { currentSession } from "@/lib/workspace";

export default async function HomePage() {
  // The landing page only needs to know whether someone is signed in, so it
  // checks the session and skips the workspace queries.
  const workspace = await currentSession();
  return (
    <div className="mx-auto flex min-h-screen max-w-6xl flex-col px-4 py-8 sm:px-6">
      <header className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="inline-block h-8 w-8 rounded-md bg-pine" aria-hidden="true" />
          <span className="font-semibold tracking-tight">Dirt Check</span>
        </div>
        <div className="flex gap-2 text-sm">
          {workspace ? (
            <Link href="/deals" className="rounded-md bg-pine px-3 py-2 text-paper">
              Open deals
            </Link>
          ) : (
            <>
              <Link href="/login" className="rounded-md px-3 py-2">
                Sign in
              </Link>
              <Link href="/signup" className="rounded-md bg-pine px-3 py-2 text-paper">
                Create workspace
              </Link>
            </>
          )}
        </div>
      </header>

      <main className="flex-1 py-12">
        <section className="grid items-center gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-pine">Vacant-land underwriting SaaS</p>
            <h1 className="mt-3 max-w-xl font-serif text-5xl leading-[1.05] tracking-tight sm:text-6xl">
              Underwrite any U.S. vacant-land parcel in minutes.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-8 text-muted">
              Dirt Check is the buy-box desk for land teams: bring your own CSV comps for $0, or
              pull Land Portal when a key is configured. Get four-exit offer math, screen a parcel
              list in batch, and send a shareable dispo packet.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href={workspace ? "/deals/new" : "/signup"}
                className="inline-flex h-12 items-center rounded-md bg-pine px-5 text-paper"
              >
                {workspace ? "New deal" : "Create workspace"}
              </Link>
              <Link href="/login" className="inline-flex h-12 items-center rounded-md border border-line bg-card px-5">
                Sign in
              </Link>
            </div>
            <div className="mt-8 max-w-xl">
              <ComplianceNote />
            </div>
          </div>

          <aside className="rounded-xl border border-line bg-card p-5 shadow-[0_20px_50px_rgba(28,25,21,0.06)]">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">What a workspace gets</p>
            <ul className="mt-4 space-y-3 text-sm leading-6">
              <li>
                <p className="font-medium">$0 comps path</p>
                <p className="text-muted">Import a CSV or type sold vacant-land sales. No paid comps API required.</p>
              </li>
              <li>
                <p className="font-medium">Four-exit buy box</p>
                <p className="text-muted">Wholesale, retail flip, seller finance, and subdivide from the same market value.</p>
              </li>
              <li>
                <p className="font-medium">Batch parcel screen</p>
                <p className="text-muted">Upload a candidate list, keep matching comps, and save the rows that pass.</p>
              </li>
              <li>
                <p className="font-medium">Shareable packets</p>
                <p className="text-muted">Print a PDF-ready underwriting packet or send a revocable read-only link.</p>
              </li>
            </ul>
          </aside>
        </section>

        <section className="mt-16">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Features</p>
          <h2 className="mt-2 font-serif text-3xl tracking-tight">Built for disposition, funding, and acquisitions desks</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Feature
              title="Nationwide parcel intake"
              body="APN, county, and state for any U.S. vacant lot, plus access, flood share, utilities, title, liens, and taxes from the seller call."
            />
            <Feature
              title="Bring-your-own comps"
              body="Manual entry or CSV import is the default $0 path. Land Portal stays optional when a workspace already has a key."
            />
            <Feature
              title="Live re-underwriting"
              body="Include or exclude a sale, add a comp, change acres or access, and re-run the same buy box without starting over."
            />
            <Feature
              title="Deal pipeline"
              body="Track new, underwritten, offer sent, under contract, passed, and closed, with notes and seller asking price on the workspace file."
            />
            <Feature
              title="Print and share"
              body="Save a clean underwriting packet, or send a public read-only link that can hide internal offer prices."
            />
            <Feature
              title="Teams and roles"
              body="Create a workspace, invite teammates, and keep every deal scoped to that organization."
            />
          </div>
        </section>

        <section className="mt-16 rounded-xl border border-line bg-card p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">How the buy-box math works</p>
          <h2 className="mt-2 font-serif text-3xl tracking-tight">A range from verified sales, not a guessed offer</h2>
          <ol className="mt-6 grid gap-4 md:grid-cols-2">
            <MathStep n="1" title="Screen the sales" body="Keep same-county vacant arm's-length comps inside the distance, age, and acreage window. Landlocked sales never comp against road frontage." />
            <MathStep n="2" title="Widen only when needed" body="If fewer than three comps survive, widen distance, then time, then acreage. Confidence drops with each step. Thin markets withhold the offer." />
            <MathStep n="3" title="Price the dirt" body="Median price per acre, size elasticity, then feature adjustments for access, flood, utilities, HOA, and unclear title. Market value is adjusted $/acre times acres." />
            <MathStep n="4" title="Apply the exit" body="Exit value is market value times the workspace exit factor. Subtract taxes, liens, mortgage, closing, survey, and holding, then minimum profit, to get walk-away and target." />
          </ol>
        </section>

        <section className="mt-16 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-moss px-6 py-8">
          <div>
            <h2 className="font-serif text-3xl tracking-tight">Open a workspace and run the next parcel.</h2>
            <p className="mt-2 max-w-xl text-sm leading-6 text-muted">
              Create a workspace for your acquisitions or dispo team, or sign in if you already have one.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/signup" className="inline-flex h-12 items-center rounded-md bg-pine px-5 text-paper">
              Create workspace
            </Link>
            <Link href="/login" className="inline-flex h-12 items-center rounded-md border border-line bg-card px-5">
              Sign in
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

function Feature({ title, body }: { title: string; body: string }) {
  return (
    <article className="rounded-lg border border-line bg-card p-4">
      <h3 className="font-medium">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
    </article>
  );
}

function MathStep({ n, title, body }: { n: string; title: string; body: string }) {
  return (
    <li className="rounded-lg border border-line bg-paper p-4">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-pine">Step {n}</p>
      <h3 className="mt-1 font-medium">{title}</h3>
      <p className="mt-2 text-sm leading-6 text-muted">{body}</p>
    </li>
  );
}
