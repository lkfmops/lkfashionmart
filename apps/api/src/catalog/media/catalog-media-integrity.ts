/**
 * Compares one published catalog image derivative recorded in the database
 * with what object storage holds. The public image route refuses (HTTP 503,
 * CATALOG_MEDIA_STORAGE_UNAVAILABLE) any object for which this returns
 * anything other than "ok", so the result names the repair needed.
 */
export type DerivativeIntegrity =
  /** Object present, same size, content-sha256 metadata matches. */
  | "ok"
  /** No object at the key: copy or re-upload it. */
  | "missing"
  /** Object present but its size differs from the manifest. */
  | "size_mismatch"
  /** Object present without the content-sha256 metadata the API checks. */
  | "digest_metadata_missing"
  /** Object present with a different content-sha256 than the manifest. */
  | "digest_metadata_mismatch";

export function classifyDerivative(
  manifest: { sha256: string; sizeBytes: number },
  object: {
    sizeBytes: number | undefined;
    metadata: Record<string, string>;
  } | null,
): DerivativeIntegrity {
  if (!object) return "missing";
  if (object.sizeBytes !== manifest.sizeBytes) return "size_mismatch";
  // S3-compatible stores lower-case user metadata names.
  const digest = Object.entries(object.metadata).find(
    ([name]) => name.toLowerCase() === "content-sha256",
  )?.[1];
  if (digest === undefined) return "digest_metadata_missing";
  if (digest !== manifest.sha256) return "digest_metadata_mismatch";
  return "ok";
}
