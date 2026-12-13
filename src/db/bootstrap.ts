import { sqlite } from "./index";

let initialized = false;

export function ensureSchema() {
  if (initialized) return;
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS trips (
      id TEXT PRIMARY KEY,
      slug TEXT NOT NULL UNIQUE,
      title_pt TEXT NOT NULL,
      title_en TEXT NOT NULL,
      destination_name TEXT NOT NULL,
      center_lat REAL NOT NULL,
      center_lng REAL NOT NULL,
      country_code TEXT NOT NULL,
      timezone TEXT NOT NULL,
      traveler_count INTEGER NOT NULL DEFAULT 2,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      dates_flexible INTEGER NOT NULL DEFAULT 0,
      default_locale TEXT NOT NULL DEFAULT 'pt-PT',
      is_public INTEGER NOT NULL DEFAULT 0,
      is_featured INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'active',
      closing_note TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT NOT NULL DEFAULT '',
      invite_code TEXT,
      organizer_name TEXT NOT NULL DEFAULT '',
      organizer_pin_hash TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS stays (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      address TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      external_url TEXT NOT NULL DEFAULT '',
      check_in_note_pt TEXT NOT NULL DEFAULT '',
      check_in_note_en TEXT NOT NULL DEFAULT '',
      luggage_strategy_note_pt TEXT NOT NULL DEFAULT '',
      luggage_strategy_note_en TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transport_legs (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      direction TEXT NOT NULL,
      mode TEXT NOT NULL,
      code TEXT NOT NULL,
      departure_time TEXT NOT NULL,
      arrival_time TEXT NOT NULL,
      terminal_or_station TEXT NOT NULL,
      transfer_summary_pt TEXT NOT NULL DEFAULT '',
      transfer_summary_en TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS days (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      day_index INTEGER NOT NULL,
      date TEXT NOT NULL,
      title_pt TEXT NOT NULL,
      title_en TEXT NOT NULL,
      theme_color_hex TEXT NOT NULL,
      summary_pt TEXT NOT NULL DEFAULT '',
      summary_en TEXT NOT NULL DEFAULT '',
      cover_image_url TEXT NOT NULL DEFAULT ''
    );

    CREATE TABLE IF NOT EXISTS clusters (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      day_id TEXT REFERENCES days(id) ON DELETE SET NULL,
      name_pt TEXT NOT NULL,
      name_en TEXT NOT NULL,
      color_hex TEXT NOT NULL,
      transit_hint_pt TEXT NOT NULL DEFAULT '',
      transit_hint_en TEXT NOT NULL DEFAULT '',
      centroid_lat REAL NOT NULL,
      centroid_lng REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS itinerary_options (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      key TEXT NOT NULL,
      label_pt TEXT NOT NULL,
      label_en TEXT NOT NULL,
      tagline_pt TEXT NOT NULL DEFAULT '',
      tagline_en TEXT NOT NULL DEFAULT '',
      recommended_pass_name TEXT NOT NULL DEFAULT '',
      pass_adjusted_total_eur REAL,
      pass_savings_note_pt TEXT NOT NULL DEFAULT '',
      pass_savings_note_en TEXT NOT NULL DEFAULT '',
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS stops (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      day_id TEXT REFERENCES days(id) ON DELETE SET NULL,
      cluster_id TEXT REFERENCES clusters(id) ON DELETE SET NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'palace',
      address TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      planned_start TEXT NOT NULL DEFAULT '',
      planned_end TEXT NOT NULL DEFAULT '',
      duration_minutes INTEGER NOT NULL DEFAULT 60,
      is_locked INTEGER NOT NULL DEFAULT 0,
      is_indoor INTEGER NOT NULL DEFAULT 1,
      booking_status TEXT NOT NULL DEFAULT 'free',
      option_key TEXT,
      estimated_cost_eur REAL NOT NULL DEFAULT 0,
      price_info_pt TEXT NOT NULL DEFAULT '',
      price_info_en TEXT NOT NULL DEFAULT '',
      opening_hours_note_pt TEXT NOT NULL DEFAULT '',
      opening_hours_note_en TEXT NOT NULL DEFAULT '',
      notes_pt TEXT NOT NULL DEFAULT '',
      notes_en TEXT NOT NULL DEFAULT '',
      transit_hint_pt TEXT NOT NULL DEFAULT '',
      transit_hint_en TEXT NOT NULL DEFAULT '',
      external_url TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      image_attribution TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'user'
    );

    CREATE TABLE IF NOT EXISTS pass_recommendations (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      price_eur REAL NOT NULL,
      verdict TEXT NOT NULL,
      target_option_key TEXT,
      coverage_summary_pt TEXT NOT NULL,
      coverage_summary_en TEXT NOT NULL,
      math_breakdown_pt TEXT NOT NULL,
      math_breakdown_en TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS trip_alerts (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      day_id TEXT REFERENCES days(id) ON DELETE SET NULL,
      severity TEXT NOT NULL,
      category TEXT NOT NULL,
      title_pt TEXT NOT NULL,
      title_en TEXT NOT NULL,
      body_pt TEXT NOT NULL,
      body_en TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS group_suggestions (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      place_name TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '',
      lat REAL,
      lng REAL,
      author_name TEXT NOT NULL,
      author_initials TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      image_url TEXT NOT NULL DEFAULT '',
      image_attribution TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      suggested_day_id TEXT REFERENCES days(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS suggestion_votes (
      id TEXT PRIMARY KEY,
      suggestion_id TEXT NOT NULL REFERENCES group_suggestions(id) ON DELETE CASCADE,
      voter_token TEXT NOT NULL,
      voter_name TEXT NOT NULL,
      voter_initials TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS suggestion_voter_unique
      ON suggestion_votes(suggestion_id, voter_token);

    CREATE TABLE IF NOT EXISTS weather_cache (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      date TEXT NOT NULL,
      hourly_json TEXT NOT NULL,
      sunrise TEXT NOT NULL,
      sunset TEXT NOT NULL,
      temp_min REAL NOT NULL,
      temp_max REAL NOT NULL,
      precip_prob_max INTEGER NOT NULL DEFAULT 0,
      weather_code INTEGER NOT NULL DEFAULT 3,
      fetched_at TEXT NOT NULL
    );

    CREATE UNIQUE INDEX IF NOT EXISTS weather_trip_date_unique
      ON weather_cache(trip_id, date);

    CREATE TABLE IF NOT EXISTS ai_jobs (
      id TEXT PRIMARY KEY,
      trip_id TEXT NOT NULL REFERENCES trips(id) ON DELETE CASCADE,
      job_type TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'queued',
      input_json TEXT NOT NULL,
      result_json TEXT,
      error TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS geocode_cache (
      query_key TEXT PRIMARY KEY,
      results_json TEXT NOT NULL,
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS place_photo_cache (
      cache_key TEXT PRIMARY KEY,
      image_url TEXT NOT NULL DEFAULT '',
      attribution TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'none',
      fetched_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS api_usage_counters (
      counter_key TEXT PRIMARY KEY,
      count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    );
  `);

  const stayColumns = sqlite
    .prepare("PRAGMA table_info(stays)")
    .all() as { name: string }[];
  if (!stayColumns.some((col) => col.name === "external_url")) {
    sqlite.exec(
      "ALTER TABLE stays ADD COLUMN external_url TEXT NOT NULL DEFAULT ''"
    );
  }

  const dayColumns = sqlite
    .prepare("PRAGMA table_info(days)")
    .all() as { name: string }[];
  if (!dayColumns.some((col) => col.name === "cover_image_url")) {
    sqlite.exec(
      "ALTER TABLE days ADD COLUMN cover_image_url TEXT NOT NULL DEFAULT ''"
    );
  }

  const stopColumns = sqlite
    .prepare("PRAGMA table_info(stops)")
    .all() as { name: string }[];
  if (!stopColumns.some((col) => col.name === "option_key")) {
    sqlite.exec("ALTER TABLE stops ADD COLUMN option_key TEXT");
  }
  if (!stopColumns.some((col) => col.name === "estimated_cost_eur")) {
    sqlite.exec(
      "ALTER TABLE stops ADD COLUMN estimated_cost_eur REAL NOT NULL DEFAULT 0"
    );
  }
  if (!stopColumns.some((col) => col.name === "transit_hint_pt")) {
    sqlite.exec(
      "ALTER TABLE stops ADD COLUMN transit_hint_pt TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!stopColumns.some((col) => col.name === "transit_hint_en")) {
    sqlite.exec(
      "ALTER TABLE stops ADD COLUMN transit_hint_en TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!stopColumns.some((col) => col.name === "image_url")) {
    sqlite.exec(
      "ALTER TABLE stops ADD COLUMN image_url TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!stopColumns.some((col) => col.name === "image_attribution")) {
    sqlite.exec(
      "ALTER TABLE stops ADD COLUMN image_attribution TEXT NOT NULL DEFAULT ''"
    );
  }

  const suggestionColumns = sqlite
    .prepare("PRAGMA table_info(group_suggestions)")
    .all() as { name: string }[];
  if (!suggestionColumns.some((col) => col.name === "image_url")) {
    sqlite.exec(
      "ALTER TABLE group_suggestions ADD COLUMN image_url TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!suggestionColumns.some((col) => col.name === "image_attribution")) {
    sqlite.exec(
      "ALTER TABLE group_suggestions ADD COLUMN image_attribution TEXT NOT NULL DEFAULT ''"
    );
  }

  const passColumns = sqlite
    .prepare("PRAGMA table_info(pass_recommendations)")
    .all() as { name: string }[];
  if (!passColumns.some((col) => col.name === "target_option_key")) {
    sqlite.exec(
      "ALTER TABLE pass_recommendations ADD COLUMN target_option_key TEXT"
    );
  }

  const tripColumns = sqlite
    .prepare("PRAGMA table_info(trips)")
    .all() as { name: string }[];
  if (!tripColumns.some((col) => col.name === "is_public")) {
    sqlite.exec(
      "ALTER TABLE trips ADD COLUMN is_public INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!tripColumns.some((col) => col.name === "invite_code")) {
    sqlite.exec("ALTER TABLE trips ADD COLUMN invite_code TEXT");
  }
  if (!tripColumns.some((col) => col.name === "organizer_name")) {
    sqlite.exec(
      "ALTER TABLE trips ADD COLUMN organizer_name TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!tripColumns.some((col) => col.name === "is_featured")) {
    sqlite.exec(
      "ALTER TABLE trips ADD COLUMN is_featured INTEGER NOT NULL DEFAULT 0"
    );
  }
  if (!tripColumns.some((col) => col.name === "status")) {
    sqlite.exec(
      "ALTER TABLE trips ADD COLUMN status TEXT NOT NULL DEFAULT 'active'"
    );
  }
  if (!tripColumns.some((col) => col.name === "closing_note")) {
    sqlite.exec(
      "ALTER TABLE trips ADD COLUMN closing_note TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!tripColumns.some((col) => col.name === "cover_image_url")) {
    sqlite.exec(
      "ALTER TABLE trips ADD COLUMN cover_image_url TEXT NOT NULL DEFAULT ''"
    );
  }
  if (!tripColumns.some((col) => col.name === "dates_flexible")) {
    sqlite.exec(
      "ALTER TABLE trips ADD COLUMN dates_flexible INTEGER NOT NULL DEFAULT 0"
    );
  }

  sqlite.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS trips_invite_code_unique ON trips(invite_code) WHERE invite_code IS NOT NULL"
  );

  initialized = true;
}
