/**
 * Meta Test Events code (`?test_event_code=TEST…`) for one browser session.
 *
 * GTM reads the code from the current page URL, so a plain SPA navigation
 * (product → checkout → order confirmation) drops it and the browser
 * Purchase never appears in Test Events even though the server copy does.
 * Capture it on landing, keep it in sessionStorage, carry it on the
 * dataLayer events, and restore it into the checkout/confirmation URL so
 * the existing GTM URL variable still resolves when tags fire after the
 * redirect. Session scope only: a new tab/session starts clean, and no
 * code is ever invented.
 */
const STORAGE_KEY = "lkfashionmart.analytics.test_event_code";
// Meta codes look like TEST33660. Accept only that shape so an arbitrary
// query value is never stored or reflected into URLs/dataLayer.
const TEST_EVENT_CODE_PATTERN = /^TEST[A-Za-z0-9_-]{1,64}$/;

function clean(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return TEST_EVENT_CODE_PATTERN.test(trimmed) ? trimmed : null;
}

/** Capture from the URL when present; otherwise return the session value. */
export function captureTestEventCode(): string | null {
  if (typeof window === "undefined") return null;
  const fromUrl = clean(
    new URLSearchParams(window.location.search).get("test_event_code"),
  );
  try {
    if (fromUrl) {
      window.sessionStorage.setItem(STORAGE_KEY, fromUrl);
      return fromUrl;
    }
    return clean(window.sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return fromUrl;
  }
}

export function getTestEventCode(): string | null {
  return captureTestEventCode();
}

/** Append the session test code to an internal path, if one is active. */
export function withTestEventCode(path: string): string {
  const code = captureTestEventCode();
  if (!code) return path;
  const separator = path.includes("?") ? "&" : "?";
  return `${path}${separator}test_event_code=${encodeURIComponent(code)}`;
}

/**
 * Restore the session code into the current URL (no navigation), for pages
 * reached by an SPA link that dropped the query — checkout above all, where
 * GTM's URL variable must resolve at purchase time.
 */
export function restoreTestEventCodeInUrl(): void {
  if (typeof window === "undefined") return;
  const code = captureTestEventCode();
  if (!code) return;
  const url = new URL(window.location.href);
  if (url.searchParams.get("test_event_code") === code) return;
  url.searchParams.set("test_event_code", code);
  window.history.replaceState(window.history.state, "", url.toString());
}
