import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-dvh max-w-lg flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-lg font-semibold">Not found</h1>
      <p className="text-sm text-text-muted">The page you're looking for doesn't exist.</p>
      <Link href="/" className="text-sm text-accent underline-offset-2 hover:underline">
        Back to gallery
      </Link>
    </div>
  );
}
