"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const OPENFREEMAP_POSITRON =
  "https://tiles.openfreemap.org/styles/positron";

export interface WizardAreaPin {
  name: string;
  lat: number;
  lng: number;
}

export interface WizardPlacePin {
  name: string;
  lat: number;
  lng: number;
}

interface WizardMapCanvasProps {
  mode: "destination" | "areas";
  destination?: {
    name: string;
    lat: number;
    lng: number;
  } | null;
  stayPin?: {
    name: string;
    lat: number;
    lng: number;
  } | null;
  areas?: WizardAreaPin[];
  selectedAreaName?: string | null;
  onSelectArea?: (name: string) => void;
  mustVisitPins?: WizardPlacePin[];
  className?: string;
}

const AREA_COLORS = ["#8E1B2E", "#156F52", "#5B3896"];

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

export function WizardMapCanvas({
  mode,
  destination,
  stayPin,
  areas = [],
  selectedAreaName,
  onSelectArea,
  mustVisitPins = [],
  className = "",
}: WizardMapCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = destination
      ? [destination.lng, destination.lat]
      : [8.5, 45.8];
    const initialZoom = destination ? (mode === "areas" ? 12.4 : 11.8) : 3.3;

    try {
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: OPENFREEMAP_POSITRON,
        center: initialCenter,
        zoom: initialZoom,
        interactive: mode === "areas",
        attributionControl: false,
      });

      if (mode === "areas") {
        map.addControl(
          new maplibregl.NavigationControl({ showCompass: false }),
          "top-right"
        );
      } else {
        map.on("load", () => {
          const layers = map.getStyle()?.layers ?? [];
          for (const layer of layers) {
            if (layer.type === "symbol") {
              try {
                map.setPaintProperty(layer.id, "text-opacity", 0.28);
                map.setPaintProperty(layer.id, "icon-opacity", 0.28);
              } catch {
                // Ignore symbol layers without opacity support
              }
            }
          }
        });
      }

      mapRef.current = map;
    } catch {
      // Fallback to gradient backdrop if WebGL unavailable
    }

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  // Animate flyTo when destination changes in Step 1
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "destination") return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    if (!destination) return;

    const el = document.createElement("div");
    el.className = "relative flex items-center justify-center";
    el.innerHTML = `
      <span style="position:absolute;width:42px;height:42px;border-radius:9999px;background:rgba(142,27,46,0.28);animation:ping 2s cubic-bezier(0,0,0.2,1) infinite;"></span>
      <span style="position:relative;width:16px;height:16px;border-radius:9999px;background:#8E1B2E;border:3px solid #FAF8F5;box-shadow:0 6px 20px rgba(16,24,38,0.45);"></span>
    `;
    const marker = new maplibregl.Marker({ element: el })
      .setLngLat([destination.lng, destination.lat])
      .addTo(map);
    markersRef.current.push(marker);

    if (prefersReducedMotion()) {
      map.jumpTo({
        center: [destination.lng, destination.lat],
        zoom: 12.2,
      });
    } else {
      map.flyTo({
        center: [destination.lng, destination.lat],
        zoom: 12.2,
        speed: 1.15,
        curve: 1.45,
        essential: true,
      });
    }
  }, [destination, mode]);

  // Render area / stay / must-visit markers in Step 4
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mode !== "areas") return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const bounds = new maplibregl.LngLatBounds();
    let pointsCount = 0;

    for (const p of mustVisitPins) {
      const el = document.createElement("div");
      el.title = p.name;
      el.style.cssText =
        "width:10px;height:10px;border-radius:9999px;background:#A67C2E;border:2px solid #FFFFFF;box-shadow:0 2px 6px rgba(16,24,38,0.35);";
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([p.lng, p.lat])
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([p.lng, p.lat]);
      pointsCount++;
    }

    if (stayPin) {
      const el = document.createElement("div");
      el.style.cssText =
        "display:flex;align-items:center;gap:5px;padding:4px 10px;border-radius:9999px;background:#101826;color:#FFFFFF;font-size:11px;font-weight:600;border:2px solid #FAF8F5;box-shadow:0 6px 18px rgba(16,24,38,0.35);white-space:nowrap;";
      el.textContent = stayPin.name.length > 26 ? `${stayPin.name.slice(0, 24)}…` : stayPin.name;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([stayPin.lng, stayPin.lat])
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([stayPin.lng, stayPin.lat]);
      pointsCount++;
    }

    areas.forEach((area, idx) => {
      const isSelected = selectedAreaName === area.name;
      const color = AREA_COLORS[idx % AREA_COLORS.length];
      const btn = document.createElement("button");
      btn.type = "button";
      btn.style.cssText = `display:flex;align-items:center;gap:6px;padding:${
        isSelected ? "6px 12px" : "4px 10px"
      };border-radius:9999px;background:${
        isSelected ? color : "#FFFFFF"
      };color:${
        isSelected ? "#FFFFFF" : "#141B26"
      };font-size:11px;font-weight:700;border:2px solid ${
        isSelected ? "#FAF8F5" : color
      };box-shadow:0 8px 20px rgba(16,24,38,0.28);cursor:pointer;white-space:nowrap;transition:transform 150ms ease;`;
      btn.innerHTML = `<span style="display:inline-flex;align-items:center;justify-content:center;width:16px;height:16px;border-radius:9999px;background:${
        isSelected ? "rgba(255,255,255,0.22)" : color
      };color:#FFFFFF;font-size:10px;">${idx + 1}</span><span>${area.name}</span>`;
      btn.onclick = () => onSelectArea?.(area.name);

      const marker = new maplibregl.Marker({ element: btn })
        .setLngLat([area.lng, area.lat])
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([area.lng, area.lat]);
      pointsCount++;
    });

    if (pointsCount >= 2) {
      map.fitBounds(bounds, {
        padding: 48,
        maxZoom: 13.8,
        duration: prefersReducedMotion() ? 0 : 750,
      });
    } else if (pointsCount === 1) {
      const pt = stayPin || areas[0] || mustVisitPins[0];
      if (pt) {
        map.flyTo({
          center: [pt.lng, pt.lat],
          zoom: 13.4,
          duration: prefersReducedMotion() ? 0 : 750,
        });
      }
    } else if (destination) {
      map.jumpTo({
        center: [destination.lng, destination.lat],
        zoom: 12.2,
      });
    }
  }, [areas, destination, mode, mustVisitPins, onSelectArea, selectedAreaName, stayPin]);

  return (
    <div
      ref={containerRef}
      className={className}
      aria-hidden={mode === "destination"}
    />
  );
}
