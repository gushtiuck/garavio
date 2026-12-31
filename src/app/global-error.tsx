"use client";

import { PageError } from "@/components/page-error";
import "./globals.css";

export default function GlobalError({
  error,
}: {
  error: Error & { digest?: string };
}) {
  return (
    <html lang="pt-PT">
      <body className="min-h-screen bg-background p-6 font-sans text-foreground">
        <main className="mx-auto max-w-xl pt-16">
          <PageError error={error} />
        </main>
      </body>
    </html>
  );
}
