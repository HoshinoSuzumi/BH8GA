import { NextRequest, NextResponse } from "next/server";
import { parseBookInput } from "@/lib/inline-badges";
import { resolveBookLink } from "@/lib/book";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const rawUrl = req.nextUrl.searchParams.get("url")?.trim() ?? "";
  const rawLocale =
    req.nextUrl.searchParams.get("locale")?.trim() ||
    req.nextUrl.searchParams.get("lang")?.trim() ||
    "";
  const locale = rawLocale === "en" ? "en" : "zh";

  const parsed = parseBookInput(rawUrl);
  if (!parsed) {
    return NextResponse.json(
      { error: "Unsupported or invalid book URL" },
      { status: 400, headers: { "Cache-Control": "no-store" } },
    );
  }

  const metadata = await resolveBookLink(parsed.canonicalUrl, locale);
  if (!metadata) {
    return NextResponse.json(
      { error: "Book item not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.json(
    {
      provider: metadata.provider,
      itemKind: metadata.itemKind,
      id: metadata.id,
      title: metadata.title,
      author: metadata.author,
      displayLabel: metadata.displayLabel,
      canonicalUrl: metadata.canonicalUrl,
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
