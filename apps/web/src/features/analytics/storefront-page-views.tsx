"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { redactSensitivePath, sendPageView } from "./gtm-ecommerce";
import { captureUtmAttribution } from "./utm";
import { captureTestEventCode } from "./test-event-code";

/**
 * The app is the single owner of page views: exactly one manual
 * `page_view` per initial load and per SPA route change. GTM/GA4 must
 * therefore have every automatic source off (Google Tag
 * `send_page_view=false`, Enhanced Measurement page loads and history
 * changes off, Pixel pushState off) — see
 * docs/analytics/gtm-production-checklist.md.
 */
export function StorefrontPageViews() {
  const pathname = usePathname();
  const previousPathname = useRef<string | null>(null);
  const previousLocation = useRef<string | null>(null);

  useEffect(() => {
    captureUtmAttribution();
    // Session-scope Meta Test Events code, before any event on this route.
    captureTestEventCode();
    if (!pathname || previousPathname.current === pathname) return;
    // Next.js updates document.title after the route commits; reading it
    // in the effect itself can capture the previous (or an empty) title.
    // Defer one frame so page_title is the new route's actual title. The
    // cleanup cancels a superseded navigation, and the pathname guard
    // keeps React StrictMode's double effect to a single event.
    const referrer = previousLocation.current ?? undefined;
    const frame = requestAnimationFrame(() => {
      if (previousPathname.current === pathname) return;
      if (sendPageView(pathname, referrer)) {
        previousPathname.current = pathname;
        previousLocation.current = redactSensitivePath(window.location.href);
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [pathname]);

  return null;
}
