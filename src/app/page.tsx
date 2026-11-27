import { isOrganizerAuthenticated } from "@/lib/auth";
import { listAccessibleTrips } from "@/lib/trip-loader";
import { HomeExperience } from "@/components/HomeExperience";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [accessibleTrips, isOrganizer] = await Promise.all([
    listAccessibleTrips(),
    isOrganizerAuthenticated(),
  ]);

  return (
    <HomeExperience
      accessibleTrips={accessibleTrips}
      initialIsOrganizer={isOrganizer}
    />
  );
}
