import { isOrganizerAuthenticated } from "@/lib/auth";
import { listHomeTrips } from "@/lib/trip-loader";
import { HomeExperience } from "@/components/HomeExperience";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [{ myTrips, featuredTrips }, isOrganizer] = await Promise.all([
    listHomeTrips(),
    isOrganizerAuthenticated(),
  ]);

  return (
    <HomeExperience
      myTrips={myTrips}
      featuredTrips={featuredTrips}
      initialIsOrganizer={isOrganizer}
    />
  );
}
