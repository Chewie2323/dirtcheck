import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4">
      <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Missing</p>
      <h1 className="mt-2 font-serif text-4xl tracking-tight">That page is not available.</h1>
      <p className="mt-3 text-sm leading-6 text-muted">
        The deal may belong to another workspace, or a share link may have been revoked.
      </p>
      <div className="mt-6 flex gap-4 text-sm font-medium text-pine">
        <Link href="/deals">Back to deals</Link>
        <Link href="/">Dirt Check home</Link>
      </div>
    </div>
  );
}
