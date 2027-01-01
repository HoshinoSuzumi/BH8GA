import { NextRequest, NextResponse } from "next/server";
import { parseMovieInput } from "@/lib/inline-badges";
import { resolveMovieLink } from "@/lib/movie";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url")?.trim() ?? "";
  const rawLocale =
    req.nextUrl.searchParams.get("locale")?.trim() ??
    req.nextUrl.searchParams.get("lang")?.trim() ??
    "";
  const locale = rawLocale === "en" ? "en" : "zh";

  const parsed = parseMovieInput(rawUrl);
  if (!parsed) {
    return NextResponse.json(
      { error: "Unsupported or invalid movie URL" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const metadata = await resolveMovieLink(parsed.canonicalUrl, locale);
  if (!metadata) {
    return NextResponse.json(
      { error: "Movie item not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      provider: metadata.provider,
      itemKind: metadata.itemKind,
      id: metadata.id,
      title: metadata.title,
      year: metadata.year,
      displayLabel: metadata.displayLabel,
      canonicalUrl: metadata.canonicalUrl,
      coverUrl: `/api/movie/cover?url=${encodeURIComponent(metadata.canonicalUrl)}`,
      hasCover: metadata.coverCandidateUrls.length > 0,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
