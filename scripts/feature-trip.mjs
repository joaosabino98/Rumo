#!/usr/bin/env node
import Database from "better-sqlite3";
import path from "node:path";

const dbPath = path.resolve(
  process.cwd(),
  process.env.DATABASE_URL || "./data/rumo.db"
);
const db = new Database(dbPath);

const args = process.argv.slice(2);
const command = args[0];

function printUsage() {
  console.log(`
Rumo CLI — Curadoria da Montra Pública (Homepage)

Uso:
  npm run feature-trip -- --list
  npm run feature-trip -- <slug> --on     (marca como público + destacado na Homepage)
  npm run feature-trip -- <slug> --off    (remove destaque da Homepage; mantém estado público)
  npm run feature-trip -- <slug> --private (remove destaque e torna a viagem privada)
`);
}

if (!command || command === "--help" || command === "-h") {
  printUsage();
  process.exit(0);
}

if (command === "--list") {
  const rows = db
    .prepare(
      "SELECT slug, title_pt, destination_name, status, is_public, is_featured FROM trips ORDER BY start_date DESC"
    )
    .all();
  if (rows.length === 0) {
    console.log("Nenhuma viagem encontrada na base de dados.");
    process.exit(0);
  }
  console.table(
    rows.map((r) => ({
      slug: r.slug,
      titulo: r.title_pt,
      destino: r.destination_name,
      estado: r.status || "active",
      publico: r.is_public ? "sim" : "não",
      destaque_home: r.is_featured ? "sim" : "não",
    }))
  );
  process.exit(0);
}

const slug = command;
const flag = args[1] || "--on";

const existing = db
  .prepare("SELECT id, slug, title_pt FROM trips WHERE slug = ?")
  .get(slug);

if (!existing) {
  console.error(`Viagem não encontrada: "${slug}"`);
  process.exit(1);
}

const now = new Date().toISOString();

if (flag === "--on") {
  db.prepare(
    "UPDATE trips SET is_public = 1, is_featured = 1, updated_at = ? WHERE id = ?"
  ).run(now, existing.id);
  console.log(
    `✓ "${existing.title_pt}" (${existing.slug}) está agora pública e destacada na Homepage.`
  );
} else if (flag === "--off") {
  db.prepare(
    "UPDATE trips SET is_featured = 0, updated_at = ? WHERE id = ?"
  ).run(now, existing.id);
  console.log(
    `✓ "${existing.title_pt}" (${existing.slug}) removida dos destaques da Homepage.`
  );
} else if (flag === "--private") {
  db.prepare(
    "UPDATE trips SET is_public = 0, is_featured = 0, updated_at = ? WHERE id = ?"
  ).run(now, existing.id);
  console.log(
    `✓ "${existing.title_pt}" (${existing.slug}) definida como privada.`
  );
} else {
  printUsage();
  process.exit(1);
}
