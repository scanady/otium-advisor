import { useId } from "react";
import "./Scene.css";

/**
 * The one full-colour picture: ridges with the light behind them. It sits at the foot of a panel whose own ground is the
 * sky (`--hero`, or `--hero-dusk`), keeps its shape at every width, and holds its light at the right, away from the words.
 */
export function Scene({ small }: { small?: boolean }) {
  const id = useId();
  return (
    <svg className={`scene${small ? " scene--small" : ""}`} viewBox="0 0 1000 420" aria-hidden>
      <defs>
        <radialGradient id={id} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="var(--hero-dawn)" stopOpacity="0.95" />
          <stop offset="0.45" stopColor="var(--hero-dawn-far)" stopOpacity="0.5" />
          <stop offset="1" stopColor="var(--hero-dawn-far)" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="852" cy="262" rx="400" ry="230" fill={`url(#${id})`} />
      <circle cx="866" cy="232" r="22" fill="var(--hero-sun)" />
      <path d="M0 330 L70 300 L128 318 L222 262 L292 296 L362 270 L442 308 L532 246 L592 278 L662 206 L716 252 L772 224 L842 268 L912 228 L1000 280 V420 H0Z" fill="var(--hero-ridge-1)" />
      <path d="M0 362 L92 330 L172 350 L272 306 L352 342 L452 314 L562 356 L652 298 L742 338 L832 294 L922 330 L1000 304 V420 H0Z" fill="var(--hero-ridge-2)" />
      <path d="M0 396 L122 370 L242 390 L382 360 L522 392 L662 358 L792 384 L902 356 L1000 378 V420 H0Z" fill="var(--hero-ridge-3)" />
    </svg>
  );
}
