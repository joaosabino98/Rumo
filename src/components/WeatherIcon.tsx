"use client";

import {
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Sun,
} from "lucide-react";

export function WeatherIcon({
  code,
  className = "h-4 w-4",
}: {
  code: number;
  className?: string;
}) {
  if (code === 0) return <Sun className={className} aria-hidden="true" />;
  if (code <= 2) return <CloudSun className={className} aria-hidden="true" />;
  if (code === 3) return <Cloud className={className} aria-hidden="true" />;
  if (code === 45 || code === 48)
    return <CloudFog className={className} aria-hidden="true" />;
  if (code >= 51 && code <= 57)
    return <CloudDrizzle className={className} aria-hidden="true" />;
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82))
    return <CloudRain className={className} aria-hidden="true" />;
  if ((code >= 71 && code <= 77) || (code >= 85 && code <= 86))
    return <CloudSnow className={className} aria-hidden="true" />;
  if (code >= 95)
    return <CloudLightning className={className} aria-hidden="true" />;
  return <Cloud className={className} aria-hidden="true" />;
}

export function formatTemp(value: number): string {
  const rounded = Math.round(value);
  return `${rounded > 0 ? "+" : ""}${rounded} °C`;
}

export function isWeatherSensitiveCode(code: number): boolean {
  return code >= 51;
}
