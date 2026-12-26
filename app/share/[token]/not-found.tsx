import Link from "next/link";

export default function SharedDealNotFound() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Missing</p>
      <h1 className="mt-2 font-serif text-4xl tracking-tight">This share link is not valid.</h1>
      <p className="mt-3 text-sm leading-6 text-muted">
        The packet may have been revoked, or the link was copied incorrectly.
      </p>
      <Link href="/" className="mt-6 text-sm font-medium text-pine">
        Dirt Check home
      </Link>
    </div>
  );
}
