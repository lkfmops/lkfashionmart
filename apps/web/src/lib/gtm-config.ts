const containerIdPattern = /^GTM-[A-Z0-9]+$/;

export function getGtmIdForRequestHost(requestHost: string | null) {
  if (process.env.NODE_ENV !== "production" || !requestHost) return undefined;

  // Analytics stays disabled until this store's own container is configured.
  const containerId = process.env.GTM_CONTAINER_ID?.trim();
  if (!containerId || !containerIdPattern.test(containerId)) return undefined;

  const canonicalUrl = process.env.CLIENT_URL;
  if (!canonicalUrl) return undefined;

  try {
    const canonical = new URL(canonicalUrl);
    const request = new URL(`http://${requestHost}`);

    if (
      canonical.protocol !== "https:" ||
      canonical.hostname !== request.hostname
    ) {
      return undefined;
    }
  } catch {
    return undefined;
  }

  return containerId;
}
