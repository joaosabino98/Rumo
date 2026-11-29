interface RumoMarkProps {
  variant?: "light" | "dark";
  className?: string;
}

/**
 * Estrela Norte — Rumo's geometric bearing mark.
 * A 45-degree northeast needle split in garnet and antique brass,
 * piercing an editorial compass ring with a north tick.
 */
export function RumoMark({
  variant = "light",
  className = "h-7 w-7",
}: RumoMarkProps) {
  const ringColor = variant === "dark" ? "#E8DFCE" : "#101826";
  const garnetColor = variant === "dark" ? "#A62339" : "#8E1B2E";
  const brassColor = variant === "dark" ? "#C59843" : "#A67C2E";

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {/* Compass ring broken cleanly where the bearing needle crosses */}
      <path
        d="M 14 42.82 A 21 21 0 0 1 42.82 14"
        stroke={ringColor}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      <path
        d="M 50 21.18 A 21 21 0 0 1 21.18 50"
        stroke={ringColor}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* North tick */}
      <line
        x1="32"
        y1="11"
        x2="32"
        y2="16"
        stroke={ringColor}
        strokeWidth="2.4"
        strokeLinecap="round"
      />
      {/* Bearing needle — upper-left garnet facet */}
      <polygon points="52,12 26.5,26.5 12,52" fill={garnetColor} />
      {/* Bearing needle — lower-right antique brass facet */}
      <polygon points="52,12 37.5,37.5 12,52" fill={brassColor} />
    </svg>
  );
}

interface RumoLogoProps {
  variant?: "light" | "dark";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: {
    mark: "h-6 w-6",
    text: "text-xl",
    gap: "gap-2",
  },
  md: {
    mark: "h-7 w-7",
    text: "text-2xl",
    gap: "gap-2.5",
  },
  lg: {
    mark: "h-9 w-9",
    text: "text-3xl",
    gap: "gap-3",
  },
} as const;

export function RumoLogo({
  variant = "light",
  size = "md",
  className = "",
}: RumoLogoProps) {
  const styles = SIZE_MAP[size];
  const textColor =
    variant === "dark" ? "text-white" : "text-[var(--ink-primary)]";

  return (
    <span
      className={`inline-flex items-center ${styles.gap} ${className}`.trim()}
    >
      <RumoMark variant={variant} className={`${styles.mark} shrink-0`} />
      <span
        className={`font-display ${styles.text} translate-y-[1px] font-medium leading-none tracking-tight ${textColor}`}
      >
        Rumo
      </span>
    </span>
  );
}
