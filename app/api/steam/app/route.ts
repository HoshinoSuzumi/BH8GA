import { NextRequest, NextResponse } from "next/server";
import { isValidSteamAppId, resolveSteamApp } from "@/lib/steam";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const appId = req.nextUrl.searchParams.get("appid")?.trim() ?? "";
  const locale = req.nextUrl.searchParams.get("lang")?.trim() === "en" ? "en" : "zh";

  if (!isValidSteamAppId(appId)) {
    return NextResponse.json({ error: "Invalid Steam App ID" }, { status: 400 });
  }

  const metadata = await resolveSteamApp(appId, locale);
  if (!metadata) {
    return NextResponse.json(
      { error: "Steam app not found" },
      {
        status: 404,
        headers: {
          "Cache-Control": "no-store",
        },
      },
    );
  }

  return NextResponse.json(
    {
      appId: metadata.appId,
      name: metadata.name,
      iconUrl: `/api/steam/icon?appid=${encodeURIComponent(metadata.appId)}`,
      storeUrl: metadata.storeUrl,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    },
  );
}
