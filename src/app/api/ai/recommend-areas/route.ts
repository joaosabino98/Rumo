import { NextResponse } from "next/server";
import { z } from "zod";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runAiJob } from "@/lib/ai";
import { haversineMeters } from "@/lib/geo";
import { searchPhotonPlaces } from "@/lib/photon";
import { isSameOriginRequest } from "@/lib/security";

const recommendSchema = z.object({
  destinationName: z.string().min(2).max(120),
  centerLat: z.number().min(-90).max(90),
  centerLng: z.number().min(-180).max(180),
  travelerCount: z.number().int().min(1).max(50).default(2),
  budgetTier: z.enum(["budget", "mid", "comfort"]).default("mid"),
  experienceStyles: z.array(z.string().max(40)).max(10).default([]),
  mustVisitPlaces: z
    .array(
      z.object({
        name: z.string().max(160),
        lat: z.number().min(-90).max(90),
        lng: z.number().min(-180).max(180),
      })
    )
    .max(20)
    .default([]),
  wishlistNote: z.string().max(800).default(""),
  startDate: z.string().max(16).optional(),
  endDate: z.string().max(16).optional(),
  locale: z.enum(["pt-PT", "en"]).default("pt-PT"),
});

interface AiAreaCandidate {
  name: string;
  searchQuery: string;
  taglinePt: string;
  taglineEn: string;
  whyItFitsPt: string;
  whyItFitsEn: string;
  transitNotePt: string;
  transitNoteEn: string;
  priceRangeNote: string;
  lat: number;
  lng: number;
}

interface AiRecommendAreasOutput {
  areas: AiAreaCandidate[];
}

function buildBookingLinks(params: {
  areaName: string;
  destinationName: string;
  startDate?: string;
  endDate?: string;
  travelerCount: number;
}) {
  const city = params.destinationName.split(",")[0]?.trim() || params.destinationName;
  const query = `${params.areaName}, ${city}`;
  const hasDates =
    Boolean(params.startDate) &&
    Boolean(params.endDate) &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.startDate || "") &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.endDate || "");

  const booking = new URL("https://www.booking.com/searchresults.html");
  booking.searchParams.set("ss", query);
  booking.searchParams.set("group_adults", String(params.travelerCount));
  booking.searchParams.set("no_rooms", String(Math.max(1, Math.ceil(params.travelerCount / 2))));
  if (hasDates) {
    booking.searchParams.set("checkin", params.startDate!);
    booking.searchParams.set("checkout", params.endDate!);
  }

  const airbnbSlug = encodeURIComponent(query).replace(/%20/g, "-");
  const airbnb = new URL(`https://www.airbnb.com/s/${airbnbSlug}/homes`);
  airbnb.searchParams.set("adults", String(params.travelerCount));
  if (hasDates) {
    airbnb.searchParams.set("checkin", params.startDate!);
    airbnb.searchParams.set("checkout", params.endDate!);
  }

  const googleHotels = new URL("https://www.google.com/travel/hotels");
  googleHotels.searchParams.set("q", `hotels in ${query}`);

  return {
    bookingUrl: booking.toString(),
    airbnbUrl: airbnb.toString(),
    googleHotelsUrl: googleHotels.toString(),
  };
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json({ error: "Forbidden origin" }, { status: 403 });
  }

  if (!(await isOrganizerAuthenticated())) {
    return NextResponse.json(
      { error: "Organizer PIN required" },
      { status: 401 }
    );
  }

  const body = await req.json().catch(() => null);
  const parsed = recommendSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid request payload" },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const budgetLabel =
    input.budgetTier === "budget"
      ? "Budget-friendly / great value"
      : input.budgetTier === "comfort"
      ? "Comfort / boutique / central upscale"
      : "Mid-range balanced value & location";

  try {
    const { data } = await runAiJob<AiRecommendAreasOutput>({
      jobType: "recommend_areas",
      schemaName: "recommended_stay_areas",
      maxTokens: 1400,
      temperature: 0.35,
      systemPrompt:
        "You are Rumo's local travel advisor. Recommend 3 distinct, real neighborhoods/districts in the destination city that make the best basecamp for this group's stay. Factor in walking proximity to the travelers' places of interest, public transit connections, group size (e.g. apartments/spacious stays for larger groups), and budget tier. Keep copy concise, warm, and scannable (max 1-2 short sentences per field) in both European Portuguese (pt-PT) and English (en). Use authentic local neighborhood names. Never invent specific hotel availability or fake exact prices; give an honest indicative nightly range note (e.g. '€110–160 / noite'). Never use technical jargon.",
      userPrompt: `Destination: ${input.destinationName} (center ${input.centerLat.toFixed(4)}, ${input.centerLng.toFixed(4)})
Group size: ${input.travelerCount} travelers
Budget tier: ${budgetLabel}
Trip styles: ${input.experienceStyles.length > 0 ? input.experienceStyles.join(", ") : "general exploration"}
Must-visit places / wishes noted by travelers: ${
        [
          ...input.mustVisitPlaces.map((p) => p.name),
          input.wishlistNote.trim(),
        ]
          .filter(Boolean)
          .join(" · ") || "none specified yet"
      }
Return 3 distinct neighborhoods.`,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["areas"],
        properties: {
          areas: {
            type: "array",
            minItems: 2,
            maxItems: 3,
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "name",
                "searchQuery",
                "taglinePt",
                "taglineEn",
                "whyItFitsPt",
                "whyItFitsEn",
                "transitNotePt",
                "transitNoteEn",
                "priceRangeNote",
                "lat",
                "lng",
              ],
              properties: {
                name: { type: "string" },
                searchQuery: { type: "string" },
                taglinePt: { type: "string" },
                taglineEn: { type: "string" },
                whyItFitsPt: { type: "string" },
                whyItFitsEn: { type: "string" },
                transitNotePt: { type: "string" },
                transitNoteEn: { type: "string" },
                priceRangeNote: { type: "string" },
                lat: { type: "number" },
                lng: { type: "number" },
              },
            },
          },
        },
      },
    });

    const verified = await Promise.all(
      (data.areas || []).slice(0, 3).map(async (area) => {
        let lat = area.lat;
        let lng = area.lng;

        const geo = await searchPhotonPlaces({
          query: area.searchQuery || `${area.name}, ${input.destinationName}`,
          centerLat: input.centerLat,
          centerLng: input.centerLng,
          limit: 2,
        }).catch(() => []);

        if (geo.length > 0) {
          const dist = haversineMeters(
            input.centerLat,
            input.centerLng,
            geo[0].lat,
            geo[0].lng
          );
          if (dist <= 20_000) {
            lat = geo[0].lat;
            lng = geo[0].lng;
          }
        }

        // Guard against hallucinated distant coords
        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lng) ||
          haversineMeters(input.centerLat, input.centerLng, lat, lng) > 25_000
        ) {
          lat = input.centerLat;
          lng = input.centerLng;
        }

        const links = buildBookingLinks({
          areaName: area.name,
          destinationName: input.destinationName,
          startDate: input.startDate,
          endDate: input.endDate,
          travelerCount: input.travelerCount,
        });

        return {
          name: area.name.trim(),
          taglinePt: area.taglinePt.trim(),
          taglineEn: area.taglineEn.trim(),
          whyItFitsPt: area.whyItFitsPt.trim(),
          whyItFitsEn: area.whyItFitsEn.trim(),
          transitNotePt: area.transitNotePt.trim(),
          transitNoteEn: area.transitNoteEn.trim(),
          priceRangeNote: area.priceRangeNote.trim(),
          lat,
          lng,
          ...links,
        };
      })
    );

    return NextResponse.json({ areas: verified });
  } catch {
    return NextResponse.json(
      { error: "Não foi possível sugerir zonas neste momento." },
      { status: 503 }
    );
  }
}
