import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { transportLegs, trips } from "@/db/schema";
import { isOrganizerAuthenticated } from "@/lib/auth";
import { runBonsaiJob } from "@/lib/bonsai";

const parseSchema = z.object({
  rawText: z.string().min(8).max(4000),
  tripSlug: z.string().optional(),
  saveToTrip: z.boolean().default(false),
});

interface ParsedLogistics {
  legs: {
    direction: "arrival" | "departure";
    mode: "flight" | "train" | "bus" | "other";
    code: string;
    departureTime: string;
    arrivalTime: string;
    terminalOrStation: string;
    transferSummaryPt: string;
    transferSummaryEn: string;
  }[];
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const parsed = parseSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Provide raw booking text (min 8 chars)." },
      { status: 400 }
    );
  }

  const { rawText, tripSlug, saveToTrip } = parsed.data;
  if (!(await isOrganizerAuthenticated(tripSlug))) {
    return NextResponse.json({ error: "Organizer PIN required" }, { status: 401 });
  }

  let tripId = "trip-viena-2026";
  if (tripSlug) {
    const [t] = await db
      .select({ id: trips.id })
      .from(trips)
      .where(eq(trips.slug, tripSlug))
      .limit(1);
    if (t) tripId = t.id;
  }

  try {
    const { jobId, data } = await runBonsaiJob<ParsedLogistics>({
      tripId,
      jobType: "parse_flight",
      schemaName: "parsed_transport_legs",
      maxTokens: 900,
      temperature: 0.1,
      systemPrompt:
        "You extract structured flight, train, or bus booking details into strict JSON. Use ISO-like timestamps YYYY-MM-DDTHH:MM. Provide concise transfer summaries in European Portuguese (pt-PT) and English (en).",
      userPrompt: `Extract all transport legs from this booking confirmation:\n\n${rawText}`,
      jsonSchema: {
        type: "object",
        additionalProperties: false,
        required: ["legs"],
        properties: {
          legs: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "direction",
                "mode",
                "code",
                "departureTime",
                "arrivalTime",
                "terminalOrStation",
                "transferSummaryPt",
                "transferSummaryEn",
              ],
              properties: {
                direction: { type: "string", enum: ["arrival", "departure"] },
                mode: {
                  type: "string",
                  enum: ["flight", "train", "bus", "other"],
                },
                code: { type: "string" },
                departureTime: { type: "string" },
                arrivalTime: { type: "string" },
                terminalOrStation: { type: "string" },
                transferSummaryPt: { type: "string" },
                transferSummaryEn: { type: "string" },
              },
            },
          },
        },
      },
    });

    if (saveToTrip && tripSlug && data.legs.length > 0) {
      for (const leg of data.legs) {
        await db.insert(transportLegs).values({
          id: `leg-${crypto.randomUUID().slice(0, 10)}`,
          tripId,
          ...leg,
        });
      }
    }

    return NextResponse.json({ jobId, legs: data.legs, saved: saveToTrip });
  } catch {
    return NextResponse.json(
      {
        error: "Não foi possível ler automaticamente a confirmação neste momento.",
      },
      { status: 503 }
    );
  }
}
