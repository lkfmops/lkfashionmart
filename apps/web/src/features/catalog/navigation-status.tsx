"use client";

import { useLinkStatus } from "next/link";
import { useFormStatus } from "react-dom";
import { Skeleton } from "@/components/ui/skeleton";

// Catalog routes stream no loading.js fallback, so pages stay complete without
// JavaScript. These confirm a click while the next page renders instead.
// https://nextjs.org/docs/app/api-reference/functions/use-link-status

/** Inside a product `<Link prefetch={false}>` with a positioned ancestor. */
export function ProductLinkStatus() {
  return (
    <PendingOverlay label="Opening product" pending={useLinkStatus().pending} />
  );
}

/** Inside a catalog `<Form>` with a positioned ancestor. */
export function CatalogFormStatus() {
  return (
    <PendingOverlay
      label="Updating products"
      pending={useFormStatus().pending}
    />
  );
}

// Covers the clicked link or form, so showing it cannot shift the layout.
function PendingOverlay({
  label,
  pending,
}: {
  label: string;
  pending: boolean;
}) {
  return (
    <>
      {pending && (
        <Skeleton
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[inherit] bg-muted/60"
        />
      )}
      <span aria-live="polite" className="sr-only">
        {pending ? label : ""}
      </span>
    </>
  );
}
