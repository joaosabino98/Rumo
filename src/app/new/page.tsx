import { isOrganizerAuthenticated } from "@/lib/auth";
import { TripCreationWizard } from "@/components/TripCreationWizard";

export const dynamic = "force-dynamic";

export default async function NewTripPage() {
  const isOrganizer = await isOrganizerAuthenticated();
  return <TripCreationWizard initialIsOrganizer={isOrganizer} />;
}
