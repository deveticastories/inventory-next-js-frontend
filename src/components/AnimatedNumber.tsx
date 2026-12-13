"use client";

import { useEffect, useRef, useState } from "react";

/** Counts up from the previous value with an ease-out curve. */
export default function AnimatedNumber({
  value,
  format = (n) => Math.round(n).toLocaleString("en-IN"),
  duration = 900,
}: {
  value: number;
  format?: (n: number) => string;
  duration?: number;
}) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  // What is on screen right now, so a change mid-animation continues from here instead of jumping.
  const current = useRef(0);

  useEffect(() => {
    const ms = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : duration;
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const k = ms ? Math.min(1, (t - start) / ms) : 1;
      const eased = 1 - Math.pow(1 - k, 3);
      current.current = a + (value - a) * eased;
      setShown(current.current);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    // Browsers pause requestAnimationFrame in background / inactive tabs; without this the number would
    // stay on the old value until a reload. Always land on the final value once the animation should be over.
    const settle = setTimeout(() => {
      cancelAnimationFrame(raf);
      current.current = value;
      setShown(value);
      from.current = value;
    }, ms + 50);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(settle);
      from.current = current.current;
    };
  }, [value, duration]);

  return <>{format(shown)}</>;
}
