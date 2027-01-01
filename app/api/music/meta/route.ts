import { NextRequest, NextResponse } from "next/server";
import { parseMusicInput } from "@/lib/inline-badges";
import { resolveMusicLink } from "@/lib/music";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url")?.trim() ?? "";
  const locale = req.nextUrl.searchParams.get("lang")?.trim() === "en" ? "en" : "zh";

  const parsed = parseMusicInput(rawUrl);
  if (!parsed) {
    return NextResponse.json(
      { error: "Unsupported or invalid music URL" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const metadata = await resolveMusicLink(parsed.canonicalUrl, locale);
  if (!metadata) {
    return NextResponse.json(
      { error: "Music item not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      provider: metadata.provider,
      itemKind: metadata.itemKind,
      id: metadata.id,
      title: metadata.title,
      artist: metadata.artist,
      displayLabel: metadata.displayLabel,
      canonicalUrl: metadata.canonicalUrl,
      coverUrl: `/api/music/cover?url=${encodeURIComponent(metadata.canonicalUrl)}`,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
