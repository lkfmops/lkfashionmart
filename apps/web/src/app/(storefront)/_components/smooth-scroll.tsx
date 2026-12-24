"use client";

import { ReactLenis } from "lenis/react";
import "lenis/dist/lenis.css";

/**
 * Official Lenis setup for the public storefront only (admin stays native).
 * Defaults are kept for feel (no arbitrary tuning): native touch scrolling,
 * and `respectReducedMotion` defaults to true, so users who prefer reduced
 * motion get instant, unsmoothed scrolling.
 */
export function SmoothScroll({ children }: { children: React.ReactNode }) {
  return (
    <ReactLenis
      root
      options={{
        autoRaf: true,
        anchors: true,
        allowNestedScroll: true,
        stopInertiaOnNavigate: true,
      }}
    >
      {children}
    </ReactLenis>
  );
}
