export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function formatDistance(meters: number): string {
  if (meters < 1000) return `${Math.round(meters / 10) * 10} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

export interface PointWithId {
  id: string;
  lat: number;
  lng: number;
}

export function kMeansClusters(points: PointWithId[], k: number): {
  assignments: Record<string, number>;
  centroids: { lat: number; lng: number }[];
} {
  if (points.length === 0 || k <= 0) {
    return { assignments: {}, centroids: [] };
  }
  const actualK = Math.min(k, points.length);
  const centroids = points.slice(0, actualK).map((p) => ({ lat: p.lat, lng: p.lng }));
  const assignments: Record<string, number> = {};

  for (let iter = 0; iter < 12; iter++) {
    let changed = false;
    for (const p of points) {
      let bestIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < actualK; i++) {
        const d = haversineMeters(p.lat, p.lng, centroids[i].lat, centroids[i].lng);
        if (d < bestDist) {
          bestDist = d;
          bestIdx = i;
        }
      }
      if (assignments[p.id] !== bestIdx) {
        assignments[p.id] = bestIdx;
        changed = true;
      }
    }
    if (!changed) break;

    for (let i = 0; i < actualK; i++) {
      const members = points.filter((p) => assignments[p.id] === i);
      if (members.length > 0) {
        centroids[i] = {
          lat: members.reduce((acc, m) => acc + m.lat, 0) / members.length,
          lng: members.reduce((acc, m) => acc + m.lng, 0) / members.length,
        };
      }
    }
  }

  return { assignments, centroids };
}
