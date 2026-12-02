import { NextResponse } from "next/server";
import fs from "node:fs";
import path from "node:path";

const SAFE_FILE_RE = /^[a-f0-9]{16}\.(jpg|jpeg|png|webp)$/;

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function GET(
  _req: Request,
  context: { params: Promise<{ file: string }> }
) {
  const { file } = await context.params;
  if (!SAFE_FILE_RE.test(file)) {
    return NextResponse.json({ error: "Invalid media file" }, { status: 400 });
  }

  const filePath = path.resolve(process.cwd(), "data", "media-cache", file);
  if (!fs.existsSync(filePath)) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ext = file.split(".").pop() || "jpg";
  const data = fs.readFileSync(filePath);

  return new NextResponse(data, {
    status: 200,
    headers: {
      "Content-Type": CONTENT_TYPES[ext] || "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}
