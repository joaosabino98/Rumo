"use client";

import { useEffect, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { ExternalLink, Home, MapPin, Minimize2, X } from "lucide-react";
import type { DayRow, ItineraryOptionRow, StayRow, StopRow } from "@/lib/types";
import {
  filterStopsForOption,
  formatEur,
  getEffectiveDayOption,
  getOptionMeta,
  type OptionFilter,
  type TripOptionPrefs,
} from "@/lib/costs";
import { buildPlaceMapUrl, type MapProvider } from "@/lib/maps";
import type { Dict, Locale } from "@/lib/i18n";
import { getStopEditorialMedia } from "@/lib/media";

interface TripMapProps {
  centerLat: number;
  centerLng: number;
  stay: StayRow | null;
  days: DayRow[];
  visibleStops: StopRow[];
  selectedDayId: string | "all";
  activeOption?: OptionFilter;
  optionPrefs?: TripOptionPrefs;
  itineraryOptions?: ItineraryOptionRow[];
  hoveredStopId: string | null;
  selectedStopId: string | null;
  onSelectStop: (stopId: string | null) => void;
  mapProvider: MapProvider;
  locale: Locale;
  expanded?: boolean;
  onToggleExpand?: () => void;
  t: Dict;
}

const OPENFREEMAP_POSITRON =
  "https://tiles.openfreemap.org/styles/positron";

export function TripMap({
  centerLat,
  centerLng,
  stay,
  days,
  visibleStops,
  selectedDayId,
  activeOption = "compare",
  optionPrefs,
  itineraryOptions = [],
  hoveredStopId,
  selectedStopId,
  onSelectStop,
  mapProvider,
  locale,
  expanded = false,
  onToggleExpand,
  t,
}: TripMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<maplibregl.Marker[]>([]);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState(false);

  const dayColorMap = new Map(days.map((d) => [d.id, d.themeColorHex]));
  const optA = getOptionMeta(itineraryOptions, "a", locale);
  const optB = getOptionMeta(itineraryOptions, "b", locale);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    try {
      const map = new maplibregl.Map({
        container: containerRef.current,
        style: OPENFREEMAP_POSITRON,
        center: [centerLng, centerLat],
        zoom: 12.6,
        attributionControl: false,
      });

      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "top-right"
      );
      map.addControl(
        new maplibregl.AttributionControl({ compact: true }),
        "bottom-right"
      );

      map.on("load", () => {
        setMapReady(true);
      });

      map.on("error", () => {
        if (!navigator.onLine) setMapError(true);
      });

      mapRef.current = map;
    } catch {
      setMapError(true);
    }

    return () => {
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
    };
  }, [centerLat, centerLng]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const id = setTimeout(() => map.resize(), 180);
    return () => clearTimeout(id);
  }, [expanded]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];

    const bounds = new maplibregl.LngLatBounds();
    let hasPoints = false;

    if (stay) {
      const el = document.createElement("div");
      el.className = "rumo-stay-marker";
      el.style.cssText =
        "width:32px;height:32px;border-radius:10px;background:#101826;color:#FAF8F5;border:2px solid #FAF8F5;box-shadow:0 4px 14px rgba(16,24,38,0.34);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:11px;cursor:pointer;";
      el.innerHTML = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>`;

      const escapeHtml = (str: string) =>
        str
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;");
      const safeStayUrl =
        stay.externalUrl && /^https?:\/\//i.test(stay.externalUrl)
          ? escapeHtml(stay.externalUrl)
          : "";

      const popup = new maplibregl.Popup({
        offset: 18,
        closeButton: false,
      }).setHTML(
        `<div style="font-size:12px;line-height:1.4"><strong style="color:#141B26">${escapeHtml(
          stay.name
        )}</strong><div style="color:#525D6E;margin-top:2px">${escapeHtml(
          stay.address
        )}</div>${
          safeStayUrl
            ? `<div style="margin-top:6px"><a href="${safeStayUrl}" target="_blank" rel="noopener noreferrer" style="color:#8E1B2E;font-weight:600;text-decoration:underline">${escapeHtml(
                t.stayWebsite
              )}</a></div>`
            : ""
        }</div>`
      );

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([stay.lng, stay.lat])
        .setPopup(popup)
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([stay.lng, stay.lat]);
      hasPoints = true;
    }

    const dayCounters = new Map<string, number>();

    for (const stop of visibleStops) {
      const dayOpt = optionPrefs
        ? getEffectiveDayOption(stop.dayId, optionPrefs)
        : activeOption;
      const baseDayColor =
        (stop.dayId && dayColorMap.get(stop.dayId)) || "#525D6E";
      const color =
        dayOpt === "compare" && stop.optionKey === "a"
          ? "#8E1B2E"
          : dayOpt === "compare" && stop.optionKey === "b"
          ? "#156F52"
          : baseDayColor;
      const trackSuffix =
        dayOpt === "compare" && stop.optionKey
          ? stop.optionKey.toUpperCase()
          : "";
      const key = `${stop.dayId || "pool"}:${trackSuffix || "shared"}`;
      const num = (dayCounters.get(key) ?? 0) + 1;
      dayCounters.set(key, num);

      const isActive =
        stop.id === hoveredStopId || stop.id === selectedStopId;

      const labelText = stop.dayId
        ? trackSuffix
          ? `${stop.sortOrder}${trackSuffix}`
          : String(dayOpt === "compare" ? stop.sortOrder : num)
        : "•";

      const isWide = labelText.length > 2;
      const el = document.createElement("button");
      el.type = "button";
      el.setAttribute("aria-label", `${labelText}. ${stop.name}`);
      el.style.cssText = `min-width:${isActive ? 34 : 28}px;height:${
        isActive ? 34 : 28
      }px;padding:0 ${isWide ? 6 : 0}px;border-radius:9999px;background:${color};color:#FFFFFF;border:${
        isActive
          ? "3px solid #101826"
          : stop.optionKey === "b" && dayOpt === "compare"
          ? "2px dashed #FAF8F5"
          : "2px solid #FAF8F5"
      };box-shadow:0 4px 12px rgba(16,24,38,0.28);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:${
        isActive ? 12 : 10.5
      }px;font-variant-numeric:tabular-nums;cursor:pointer;transition:transform 150ms ease;z-index:${
        isActive ? 25 : 10
      };`;
      el.textContent = labelText;

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        onSelectStop(stop.id);
      });

      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([stop.lng, stop.lat])
        .addTo(map);
      markersRef.current.push(marker);
      bounds.extend([stop.lng, stop.lat]);
      hasPoints = true;
    }

    if (mapReady && map.isStyleLoaded()) {
      const features: GeoJSON.Feature<GeoJSON.LineString>[] = [];
      const dayIdsToDraw =
        selectedDayId === "all"
          ? days.map((d) => d.id)
          : [selectedDayId];

      for (const dId of dayIdsToDraw) {
        const dStops = visibleStops.filter((s) => s.dayId === dId);
        if (dStops.length === 0) continue;

        const dayOpt = optionPrefs
          ? getEffectiveDayOption(dId, optionPrefs)
          : activeOption;
        const hasBranches =
          dayOpt === "compare" &&
          dStops.some((s) => s.optionKey === "a" || s.optionKey === "b");

        const tracksToDraw: { stops: StopRow[]; color: string }[] = hasBranches
          ? [
              {
                stops: filterStopsForOption(dStops, "a"),
                color: "#8E1B2E",
              },
              {
                stops: filterStopsForOption(dStops, "b"),
                color: "#156F52",
              },
            ]
          : [
              {
                stops: dStops,
                color: dayColorMap.get(dId) || "#141B26",
              },
            ];

        for (const track of tracksToDraw) {
          const coords: [number, number][] = [];
          if (stay && selectedDayId !== "all") {
            coords.push([stay.lng, stay.lat]);
          }
          for (const s of track.stops) {
            coords.push([s.lng, s.lat]);
          }
          if (coords.length >= 2) {
            features.push({
              type: "Feature",
              properties: {
                color: track.color,
              },
              geometry: {
                type: "LineString",
                coordinates: coords,
              },
            });
          }
        }
      }

      const geojson: GeoJSON.FeatureCollection = {
        type: "FeatureCollection",
        features,
      };

      const existingSource = map.getSource("rumo-routes") as
        | maplibregl.GeoJSONSource
        | undefined;
      if (existingSource) {
        existingSource.setData(geojson);
      } else {
        map.addSource("rumo-routes", {
          type: "geojson",
          data: geojson,
        });
        map.addLayer({
          id: "rumo-routes-line",
          type: "line",
          source: "rumo-routes",
          layout: {
            "line-join": "round",
            "line-cap": "round",
          },
          paint: {
            "line-color": ["get", "color"],
            "line-width": 3,
            "line-opacity": 0.75,
            "line-dasharray": [2, 1.5],
          },
        });
      }
    }

    if (hasPoints && !hoveredStopId && !selectedStopId) {
      map.fitBounds(bounds, {
        padding: { top: 56, bottom: 72, left: 48, right: 48 },
        maxZoom: 14.5,
        duration: 450,
      });
    }
  }, [
    stay,
    days,
    visibleStops,
    selectedDayId,
    activeOption,
    optionPrefs,
    hoveredStopId,
    selectedStopId,
    mapReady,
    onSelectStop,
    t.stayWebsite,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedStopId) return;
    const target = visibleStops.find((s) => s.id === selectedStopId);
    if (!target) return;
    map.easeTo({
      center: [target.lng, target.lat],
      zoom: Math.max(map.getZoom(), 14.2),
      duration: 380,
    });
  }, [selectedStopId, visibleStops]);

  const activeFocusId = selectedStopId || hoveredStopId;
  const focusedStop = activeFocusId
    ? visibleStops.find((s) => s.id === activeFocusId) ?? null
    : null;
  const focusedMedia = focusedStop ? getStopEditorialMedia(focusedStop) : null;

  if (mapError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--bg-stone)] p-6 text-center text-sm text-[var(--ink-secondary)]">
        <MapPin className="mb-2 h-6 w-6 text-[var(--ink-primary)]" />
        <p className="font-display text-lg text-[var(--ink-primary)]">
          {locale === "pt-PT"
            ? "Mapa indisponível sem ligação"
            : "Map unavailable offline"}
        </p>
        <p className="mt-1 max-w-xs text-xs leading-relaxed">
          {locale === "pt-PT"
            ? "Usa os botões de navegação em cada local para abrir direções no Apple Maps ou Google Maps."
            : "Use the navigation buttons on each stop to open directions in Apple Maps or Google Maps."}
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#EAE6DD]">
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-left quiet legend */}
      <div className="pointer-events-none absolute left-3.5 top-3.5 flex flex-wrap items-center gap-1.5">
        {stay && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5]/95 px-3 py-1 text-xs font-medium text-[var(--ink-primary)] shadow-xs backdrop-blur-md">
            <Home className="h-3 w-3 text-[var(--accent-garnet)]" />
            {t.stayAnchor}
          </span>
        )}
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] bg-[#FAF8F5]/95 px-3 py-1 text-xs font-medium tabular-nums text-[var(--ink-secondary)] shadow-xs backdrop-blur-md">
          {visibleStops.length}{" "}
          {locale === "pt-PT"
            ? visibleStops.length === 1
              ? "paragem"
              : "paragens"
            : visibleStops.length === 1
            ? "stop"
            : "stops"}
        </span>
      </div>

      {/* Close fullscreen map button (mobile overlay) */}
      {expanded && onToggleExpand && (
        <button
          type="button"
          onClick={onToggleExpand}
          className="absolute right-12 top-3.5 z-20 inline-flex items-center gap-1.5 rounded-full bg-[#101826] px-3.5 py-1.5 text-xs font-semibold text-white shadow-md"
        >
          <Minimize2 className="h-3.5 w-3.5" />
          {t.collapseMap}
        </button>
      )}

      {/* Floating Photographic Preview Card when a stop is focused */}
      {focusedStop && (
        <div className="absolute bottom-8 left-3.5 right-3.5 z-20 overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[#FAF8F5]/96 shadow-xl backdrop-blur-md">
          <div className="flex items-stretch gap-3 p-3">
            {focusedMedia && (
              <img
                src={focusedMedia.src}
                alt={locale === "pt-PT" ? focusedMedia.altPt : focusedMedia.altEn}
                className="h-20 w-24 shrink-0 rounded-xl object-cover"
              />
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {focusedStop.plannedStart && (
                      <span className="text-[11px] font-semibold tabular-nums text-[var(--accent-garnet)]">
                        {focusedStop.plannedStart}
                        {focusedStop.plannedEnd
                          ? ` – ${focusedStop.plannedEnd}`
                          : ""}
                      </span>
                    )}
                    {focusedStop.optionKey && (
                      <span className="rounded-full bg-[var(--bg-stone)] px-2 py-0.2 text-[10px] font-semibold text-[var(--ink-primary)]">
                        {focusedStop.optionKey === "a"
                          ? optA.label
                          : optB.label}
                      </span>
                    )}
                    {focusedStop.estimatedCostEur > 0 && (
                      <span className="text-[11px] font-semibold tabular-nums text-[var(--ink-primary)]">
                        · {formatEur(focusedStop.estimatedCostEur, locale)}
                      </span>
                    )}
                  </div>
                  <h4 className="line-clamp-1 font-display text-base font-medium text-[var(--ink-primary)]">
                    {focusedStop.name}
                  </h4>
                </div>
                {selectedStopId && (
                  <button
                    type="button"
                    onClick={() => onSelectStop(null)}
                    className="rounded-full p-1 text-[var(--ink-secondary)] hover:bg-[var(--bg-stone)] hover:text-[var(--ink-primary)]"
                    aria-label={t.close}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {focusedStop.address && (
                <p className="mt-0.5 truncate text-xs text-[var(--ink-secondary)]">
                  {focusedStop.address}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center gap-3">
                {focusedStop.externalUrl && (
                  <a
                    href={focusedStop.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--accent-garnet)] hover:underline"
                  >
                    <ExternalLink className="h-3 w-3" />
                    {focusedStop.category === "stay"
                      ? t.stayWebsite
                      : t.placeWebsite}
                  </a>
                )}
                <a
                  href={buildPlaceMapUrl(mapProvider, {
                    name: focusedStop.name,
                    address: focusedStop.address,
                    lat: focusedStop.lat,
                    lng: focusedStop.lng,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--ink-primary)] hover:text-[var(--accent-garnet)]"
                >
                  <ExternalLink className="h-3 w-3" />
                  {t.navigateHere}
                </a>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
