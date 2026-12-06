"use client";

import { lazy, Suspense, useEffect, useState } from "react";

const Snowfall = lazy(() => import("react-snowfall"));

export function HomepageSnowfall() {
  const [motionAllowed, setMotionAllowed] = useState(false);
  const [snowflakeImage, setSnowflakeImage] = useState<HTMLImageElement | null>(
    null,
  );
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setMotionAllowed(!preference.matches);

    updatePreference();
    preference.addEventListener("change", updatePreference);

    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (!motionAllowed || snowflakeImage) return;

    const image = new window.Image();
    image.onload = () => setSnowflakeImage(image);
    image.src = "/snowflake.svg";

    return () => {
      image.onload = null;
    };
  }, [motionAllowed, snowflakeImage]);

  if (!motionAllowed || !snowflakeImage || ended) return null;

  return (
    // WCAG 2.2.2 allows automatic motion without a stop control only if it
    // ends within five seconds: fade out from 4s to 5s, then unmount.
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-10 animate-out fade-out duration-1000 delay-4000 fill-mode-forwards"
      onAnimationEnd={() => setEnded(true)}
    >
      <Suspense fallback={null}>
        <Snowfall
          images={[snowflakeImage]}
          opacity={[0.41, 0.68]}
          radius={[5, 15]}
          snowflakeCount={200}
          speed={[0.6, 1.4]}
          wind={[0, 2]}
        />
      </Suspense>
    </div>
  );
}
