"use client";

import { useLinkStatus } from "next/link";
import { useFormStatus } from "react-dom";

// Catalog routes stream no loading.js fallback, so pages stay complete without
// JavaScript. These confirm a click while the next page renders instead.
// https://nextjs.org/docs/app/api-reference/functions/use-link-status

/** Inside a product `<Link prefetch={false}>` with a positioned ancestor. */
export function ProductLinkStatus() {
  return (
    <PendingHint label="Opening product" pending={useLinkStatus().pending} />
  );
}

/** Inside a catalog `<Form>` with a positioned ancestor. */
export function CatalogFormStatus() {
  return (
    <PendingHint label="Updating products" pending={useFormStatus().pending} />
  );
}

// Fixed size and always rendered, so showing it cannot shift the layout.
function PendingHint({ label, pending }: { label: string; pending: boolean }) {
  return (
    <>
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 bottom-0 h-0.5 bg-primary transition-opacity motion-safe:animate-pulse ${pending ? "opacity-100" : "opacity-0"}`}
      />
      <span aria-live="polite" className="sr-only">
        {pending ? label : ""}
      </span>
    </>
  );
}
