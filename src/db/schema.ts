import {
  sqliteTable,
  text,
  integer,
  real,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const trips = sqliteTable("trips", {
  id: text("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  titlePt: text("title_pt").notNull(),
  titleEn: text("title_en").notNull(),
  destinationName: text("destination_name").notNull(),
  centerLat: real("center_lat").notNull(),
  centerLng: real("center_lng").notNull(),
  countryCode: text("country_code").notNull(),
  timezone: text("timezone").notNull(),
  travelerCount: integer("traveler_count").notNull().default(2),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  datesFlexible: integer("dates_flexible", { mode: "boolean" })
    .notNull()
    .default(false),
  defaultLocale: text("default_locale").notNull().default("pt-PT"),
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  isFeatured: integer("is_featured", { mode: "boolean" }).notNull().default(false),
  status: text("status").notNull().default("active"), // active | archived
  closingNote: text("closing_note").notNull().default(""),
  coverImageUrl: text("cover_image_url").notNull().default(""),
  inviteCode: text("invite_code"),
  organizerName: text("organizer_name").notNull().default(""),
  organizerPinHash: text("organizer_pin_hash"),
  createdAt: text("created_at").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const stays = sqliteTable("stays", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  address: text("address").notNull(),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  externalUrl: text("external_url").notNull().default(""),
  checkInNotePt: text("check_in_note_pt").notNull().default(""),
  checkInNoteEn: text("check_in_note_en").notNull().default(""),
  luggageStrategyNotePt: text("luggage_strategy_note_pt").notNull().default(""),
  luggageStrategyNoteEn: text("luggage_strategy_note_en").notNull().default(""),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
});

export const transportLegs = sqliteTable("transport_legs", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  direction: text("direction").notNull(), // arrival | departure
  mode: text("mode").notNull(), // flight | train | bus | other
  code: text("code").notNull(),
  departureTime: text("departure_time").notNull(),
  arrivalTime: text("arrival_time").notNull(),
  terminalOrStation: text("terminal_or_station").notNull(),
  transferSummaryPt: text("transfer_summary_pt").notNull().default(""),
  transferSummaryEn: text("transfer_summary_en").notNull().default(""),
});

export const days = sqliteTable("days", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  dayIndex: integer("day_index").notNull(),
  date: text("date").notNull(),
  titlePt: text("title_pt").notNull(),
  titleEn: text("title_en").notNull(),
  themeColorHex: text("theme_color_hex").notNull(),
  summaryPt: text("summary_pt").notNull().default(""),
  summaryEn: text("summary_en").notNull().default(""),
  coverImageUrl: text("cover_image_url").notNull().default(""),
});

export const clusters = sqliteTable("clusters", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  dayId: text("day_id").references(() => days.id, { onDelete: "set null" }),
  namePt: text("name_pt").notNull(),
  nameEn: text("name_en").notNull(),
  colorHex: text("color_hex").notNull(),
  transitHintPt: text("transit_hint_pt").notNull().default(""),
  transitHintEn: text("transit_hint_en").notNull().default(""),
  centroidLat: real("centroid_lat").notNull(),
  centroidLng: real("centroid_lng").notNull(),
});

export const itineraryOptions = sqliteTable("itinerary_options", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  key: text("key").notNull(), // 'a' | 'b'
  labelPt: text("label_pt").notNull(),
  labelEn: text("label_en").notNull(),
  taglinePt: text("tagline_pt").notNull().default(""),
  taglineEn: text("tagline_en").notNull().default(""),
  recommendedPassName: text("recommended_pass_name").notNull().default(""),
  passAdjustedTotalEur: real("pass_adjusted_total_eur"),
  passSavingsNotePt: text("pass_savings_note_pt").notNull().default(""),
  passSavingsNoteEn: text("pass_savings_note_en").notNull().default(""),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const stops = sqliteTable("stops", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  dayId: text("day_id").references(() => days.id, { onDelete: "set null" }),
  clusterId: text("cluster_id").references(() => clusters.id, {
    onDelete: "set null",
  }),
  sortOrder: integer("sort_order").notNull().default(0),
  name: text("name").notNull(),
  category: text("category").notNull().default("palace"),
  address: text("address").notNull().default(""),
  lat: real("lat").notNull(),
  lng: real("lng").notNull(),
  plannedStart: text("planned_start").notNull().default(""),
  plannedEnd: text("planned_end").notNull().default(""),
  durationMinutes: integer("duration_minutes").notNull().default(60),
  isLocked: integer("is_locked", { mode: "boolean" }).notNull().default(false),
  isIndoor: integer("is_indoor", { mode: "boolean" }).notNull().default(true),
  bookingStatus: text("booking_status").notNull().default("free"),
  optionKey: text("option_key"),
  estimatedCostEur: real("estimated_cost_eur").notNull().default(0),
  priceInfoPt: text("price_info_pt").notNull().default(""),
  priceInfoEn: text("price_info_en").notNull().default(""),
  openingHoursNotePt: text("opening_hours_note_pt").notNull().default(""),
  openingHoursNoteEn: text("opening_hours_note_en").notNull().default(""),
  notesPt: text("notes_pt").notNull().default(""),
  notesEn: text("notes_en").notNull().default(""),
  transitHintPt: text("transit_hint_pt").notNull().default(""),
  transitHintEn: text("transit_hint_en").notNull().default(""),
  externalUrl: text("external_url").notNull().default(""),
  imageUrl: text("image_url").notNull().default(""),
  imageAttribution: text("image_attribution").notNull().default(""),
  source: text("source").notNull().default("user"),
});

export const passRecommendations = sqliteTable("pass_recommendations", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  priceEur: real("price_eur").notNull(),
  verdict: text("verdict").notNull(), // recommended | conditional | skip
  targetOptionKey: text("target_option_key"),
  coverageSummaryPt: text("coverage_summary_pt").notNull(),
  coverageSummaryEn: text("coverage_summary_en").notNull(),
  mathBreakdownPt: text("math_breakdown_pt").notNull(),
  mathBreakdownEn: text("math_breakdown_en").notNull(),
});

export const tripAlerts = sqliteTable("trip_alerts", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  dayId: text("day_id").references(() => days.id, { onDelete: "set null" }),
  severity: text("severity").notNull(), // critical | warning | tip
  category: text("category").notNull(), // transit | closure | weather | booking
  titlePt: text("title_pt").notNull(),
  titleEn: text("title_en").notNull(),
  bodyPt: text("body_pt").notNull(),
  bodyEn: text("body_en").notNull(),
});

export const groupSuggestions = sqliteTable("group_suggestions", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  placeName: text("place_name").notNull(),
  address: text("address").notNull().default(""),
  lat: real("lat"),
  lng: real("lng"),
  authorName: text("author_name").notNull(),
  authorInitials: text("author_initials").notNull(),
  note: text("note").notNull().default(""),
  imageUrl: text("image_url").notNull().default(""),
  imageAttribution: text("image_attribution").notNull().default(""),
  status: text("status").notNull().default("open"), // open | approved | archived
  suggestedDayId: text("suggested_day_id").references(() => days.id, {
    onDelete: "set null",
  }),
  createdAt: text("created_at").notNull(),
});

export const suggestionVotes = sqliteTable(
  "suggestion_votes",
  {
    id: text("id").primaryKey(),
    suggestionId: text("suggestion_id")
      .notNull()
      .references(() => groupSuggestions.id, { onDelete: "cascade" }),
    voterToken: text("voter_token").notNull(),
    voterName: text("voter_name").notNull(),
    voterInitials: text("voter_initials").notNull(),
    createdAt: text("created_at").notNull(),
  },
  (table) => [
    uniqueIndex("suggestion_voter_unique").on(
      table.suggestionId,
      table.voterToken
    ),
  ]
);

export const weatherCache = sqliteTable(
  "weather_cache",
  {
    id: text("id").primaryKey(),
    tripId: text("trip_id")
      .notNull()
      .references(() => trips.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    hourlyJson: text("hourly_json").notNull(),
    sunrise: text("sunrise").notNull(),
    sunset: text("sunset").notNull(),
    tempMin: real("temp_min").notNull(),
    tempMax: real("temp_max").notNull(),
    precipProbMax: integer("precip_prob_max").notNull().default(0),
    weatherCode: integer("weather_code").notNull().default(3),
    fetchedAt: text("fetched_at").notNull(),
  },
  (table) => [
    uniqueIndex("weather_trip_date_unique").on(table.tripId, table.date),
  ]
);

export const aiJobs = sqliteTable("ai_jobs", {
  id: text("id").primaryKey(),
  tripId: text("trip_id")
    .notNull()
    .references(() => trips.id, { onDelete: "cascade" }),
  jobType: text("job_type").notNull(), // full_plan | reoptimize_day | discover_places | parse_flight
  status: text("status").notNull().default("queued"), // queued | running | completed | failed
  inputJson: text("input_json").notNull(),
  resultJson: text("result_json"),
  error: text("error"),
  createdAt: text("created_at").notNull(),
  completedAt: text("completed_at"),
});

export const geocodeCache = sqliteTable("geocode_cache", {
  queryKey: text("query_key").primaryKey(),
  resultsJson: text("results_json").notNull(),
  fetchedAt: text("fetched_at").notNull(),
});

export const placePhotoCache = sqliteTable("place_photo_cache", {
  cacheKey: text("cache_key").primaryKey(),
  imageUrl: text("image_url").notNull().default(""),
  attribution: text("attribution").notNull().default(""),
  source: text("source").notNull().default("none"), // wikimedia | google_places | none
  fetchedAt: text("fetched_at").notNull(),
});

export const apiUsageCounters = sqliteTable("api_usage_counters", {
  counterKey: text("counter_key").primaryKey(),
  count: integer("count").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});
