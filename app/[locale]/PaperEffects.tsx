"use client";

import { useEffect, useRef } from "react";

// Match the 24px grid of dot-paper.svg, tiled from the top center.
const step = 24;
const radius = 168;
const size = radius * 2;

export function PaperEffects() {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const layer = canvas.current!;
    const context = layer.getContext("2d");
    if (!context) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const scale = Math.min(window.devicePixelRatio, 2);
    layer.width = layer.height = size * scale;
    context.scale(scale, scale);
    context.fillStyle = "#efa31c";

    let frame = 0;
    let x = 0,
      y = 0,
      lastMove = -Infinity,
      pulse = -Infinity;
    const reset = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastMove = pulse = -Infinity;
      context.clearRect(0, 0, size, size);
    };

    const draw = (now: number) => {
      frame = 0;
      context.clearRect(0, 0, size, size);
      const hover = Math.max(0, Math.min(1, 1 - (now - lastMove - 80) / 520));
      const progress = Math.min(1, Math.max(0, (now - pulse) / 780));
      if (hover <= 0 && progress >= 1) return;

      const wave = 145 * (1 - (1 - progress) ** 2);
      const left = x - radius;
      const top = y - radius;
      layer.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      const startX =
        (((document.documentElement.clientWidth / 2 + step / 2 - left) % step) + step) % step;
      const startY = (((step / 2 - top) % step) + step) % step;
      for (let i = startX; i < size; i += step) {
        for (let j = startY; j < size; j += step) {
          const distance = Math.hypot(i - radius, j - radius);
          const light = Math.max(0, 1 - distance / 120) ** 2 * hover;
          const ring = Math.max(0, 1 - Math.abs(distance - wave) / 23) * (1 - progress);
          const strength = Math.max(light, ring);
          if (strength <= 0.01) continue;
          context.globalAlpha = strength * 0.8;
          context.beginPath();
          context.arc(i, j, 1 + strength * 1.75, 0, Math.PI * 2);
          context.fill();
        }
      }
      frame = requestAnimationFrame(draw);
    };

    const respond = (event: PointerEvent) => {
      const tap = event.type === "pointerup";
      if (
        reduced.matches ||
        !event.isPrimary ||
        document.querySelector('.hero[data-paused="true"]')
      )
        return;
      if (
        tap &&
        (event.button !== 0 ||
          (event.target as Element).closest(
            'a, button, input, textarea, select, summary, [role="button"], [contenteditable]',
          ))
      )
        return;
      const now = performance.now();
      if (!tap && (event.pointerType === "touch" || event.buttons || now - pulse < 780)) return;
      x = Math.round(event.clientX);
      y = Math.round(event.clientY);
      if (tap) pulse = now;
      else lastMove = now;
      if (!frame) frame = requestAnimationFrame(draw);
    };
    window.addEventListener("pointermove", respond, { passive: true });
    window.addEventListener("pointerup", respond, { passive: true });
    window.addEventListener("resize", reset);
    document.addEventListener("visibilitychange", reset);
    reduced.addEventListener("change", reset);
    return () => {
      reset();
      window.removeEventListener("pointermove", respond);
      window.removeEventListener("pointerup", respond);
      window.removeEventListener("resize", reset);
      document.removeEventListener("visibilitychange", reset);
      reduced.removeEventListener("change", reset);
    };
  }, []);

  return (
    <div className="paper-effects" aria-hidden="true">
      {[-660, -276, 108, 492, 876].flatMap((offset, column) =>
        [60, 444, 828, 1212].map((top, row) => (
          <i
            key={offset + ":" + top}
            style={{
              left: `calc(50% + ${offset}px)`,
              top,
              animationDelay: `-${(column * 3.7 + row * 5.3) % 9}s`,
            }}
          />
        )),
      )}
      <canvas ref={canvas} style={{ width: size, height: size }} />
    </div>
  );
}
