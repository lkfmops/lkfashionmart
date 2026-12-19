"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { sendPageView } from "./gtm-ecommerce";
import { captureUtmAttribution } from "./utm";

export function StorefrontPageViews() {
  const pathname = usePathname();
  const previousPathname = useRef<string | null>(null);

  useEffect(() => {
    captureUtmAttribution();
    if (!pathname || previousPathname.current === pathname) return;
    if (sendPageView(pathname)) previousPathname.current = pathname;
  }, [pathname]);

  return null;
}
