import { loadTripBySlug, listTrips } from "@/lib/trip-loader";
import { HomeExperience } from "@/components/HomeExperience";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const allTrips = await listTrips();
  const primarySlug = allTrips[0]?.slug;
  const featuredPayload = primarySlug
    ? await loadTripBySlug(primarySlug)
    : null;

  return (
    <HomeExperience
      allTrips={allTrips}
      featuredPayload={featuredPayload}
    />
  );
}
