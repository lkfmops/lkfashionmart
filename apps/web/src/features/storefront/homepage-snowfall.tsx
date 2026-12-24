"use client";

import { lazy, Suspense, useCallback, useEffect, useState } from "react";

const Snowfall = lazy(() => import("react-snowfall"));

function SnowfallCanvas({
  image,
  onStarted,
}: {
  image: HTMLImageElement | null;
  onStarted: () => void;
}) {
  useEffect(() => {
    onStarted();
  }, [onStarted]);

  return (
    <Snowfall
      color="#a9bfd1"
      images={image ? [image] : undefined}
      opacity={[0.55, 0.85]}
      radius={[5, 15]}
      snowflakeCount={200}
      speed={[0.6, 1.4]}
      wind={[0, 2]}
    />
  );
}

export function HomepageSnowfall() {
  const [motionAllowed, setMotionAllowed] = useState(false);
  const [snowflakeImage, setSnowflakeImage] = useState<HTMLImageElement | null>(
    null,
  );
  const [imageFailed, setImageFailed] = useState(false);
  const [started, setStarted] = useState(false);
  const [ended, setEnded] = useState(false);
  const handleStarted = useCallback(() => setStarted(true), []);

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setMotionAllowed(!preference.matches);

    updatePreference();
    preference.addEventListener("change", updatePreference);

    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (!motionAllowed || snowflakeImage || imageFailed) return;

    const image = new window.Image();
    image.onload = () => setSnowflakeImage(image);
    image.onerror = () => setImageFailed(true);
    image.src = "/snowflake.svg";

    return () => {
      image.onload = null;
      image.onerror = null;
    };
  }, [imageFailed, motionAllowed, snowflakeImage]);

  if (!motionAllowed || (!snowflakeImage && !imageFailed) || ended) return null;

  return (
    // Keep the snowfall falling for 30 seconds after the canvas mounts,
    // then fade it out over one second and unmount. Reduced-motion users
    // never see it, and it never blocks clicks.
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-10 ${
        started
          ? "animate-out fade-out duration-1000 delay-[30s] fill-mode-forwards"
          : ""
      }`}
      onAnimationEnd={() => setEnded(true)}
    >
      <Suspense fallback={null}>
        <SnowfallCanvas image={snowflakeImage} onStarted={handleStarted} />
      </Suspense>
    </div>
  );
}
