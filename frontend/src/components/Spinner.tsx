import type { CSSProperties } from "react";

export type SpinnerSize = "xs" | "sm" | "md" | "lg" | number;

const SPINNER_SIZES: Record<"xs" | "sm" | "md" | "lg", number> = {
  xs: 16,
  sm: 20,
  md: 26,
  lg: 38
};

export type SpinnerProps = {
  size?: SpinnerSize;
  className?: string;
  style?: CSSProperties;
  label?: string;
};

/**
 * Stageshow & Benji Taylor Craft: Sacred geometry circular loader.
 * Pure vector SVG with mathematical stroke-dasharray and 60fps hardware rotation.
 */
export function Spinner({
  size = "md",
  className = "",
  style,
  label = "Загрузка..."
}: SpinnerProps) {
  const pixelSize = typeof size === "number" ? size : SPINNER_SIZES[size];

  return (
    <svg
      className={`sm-spinner ${className}`}
      width={pixelSize}
      height={pixelSize}
      viewBox="0 0 24 24"
      fill="none"
      role="status"
      aria-label={label}
      style={style}
    >
      <circle
        className="sm-spinner-track"
        cx="12"
        cy="12"
        r="9.5"
        stroke="currentColor"
        strokeWidth="2.5"
        opacity="0.18"
      />
      <circle
        className="sm-spinner-head"
        cx="12"
        cy="12"
        r="9.5"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeDasharray="18 42"
      />
    </svg>
  );
}

export function ScreenLoader({
  label = "Загружаем...",
  className = "",
  size = "lg"
}: {
  label?: string;
  className?: string;
  size?: SpinnerSize;
}) {
  return (
    <div className={`sm-screen-loader ${className}`} role="status" aria-label={label}>
      <Spinner size={size} label={label} />
      {label ? <span className="sm-screen-loader-label">{label}</span> : null}
    </div>
  );
}
