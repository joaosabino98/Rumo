import { notFound } from "next/navigation";
import { loadTripBySlug } from "@/lib/trip-loader";
import { TripWorkspace } from "@/components/TripWorkspace";

export const dynamic = "force-dynamic";

export default async function TripPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ day?: string; tab?: string }>;
}) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const payload = await loadTripBySlug(slug);
  if (!payload) {
    notFound();
  }

  return (
    <TripWorkspace
      initialData={payload}
      initialDayParam={query.day}
      initialTabParam={query.tab}
    />
  );
}
