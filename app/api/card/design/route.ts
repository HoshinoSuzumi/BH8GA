import { revalidatePath } from "next/cache";
import type { NextAuthRequest } from "next-auth";
import { NextResponse } from "next/server";
import {
  changeCardDesignStatus,
  deleteCardDesign,
  fetchCardDesign,
  fetchCardDesigns,
  newCardDesign,
  updateCardDesign,
} from "@/app/actions/card";
import { auth } from "@/auth";
import { decodeThumbhash } from "@/lib/thumbhash";
import { deleteBlob, toSignedBlobUrl } from "@/lib/blob";

function revalidateCardPages() {
  revalidatePath("/[locale]", "page");
  revalidatePath("/[locale]/gallery", "page");
}

export const GET = auth(async function GET() {
  const designs = await fetchCardDesigns();
  const cards = await Promise.all(
    designs.map(async (design) => ({
      ...design,
      image_url: await toSignedBlobUrl(design.image),
    })),
  );
  return NextResponse.json(cards);
});

export const POST = auth(async function POST(req: NextAuthRequest) {
  if (!req.auth) return NextResponse.json(null, { status: 401 });
  const card = await req.json();
  if (!decodeThumbhash(card.thumbhash)) return NextResponse.json(null, { status: 400 });
  await newCardDesign(card);
  revalidateCardPages();
  return NextResponse.json(null, { status: 201 });
});

export const PUT = auth(async function PUT(req: NextAuthRequest) {
  if (!req.auth) return NextResponse.json(null, { status: 401 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json(null, { status: 400 });
  const card = await req.json();
  const previous = await fetchCardDesign(id);
  if (!previous) return NextResponse.json(null, { status: 404 });
  if (card.image === undefined || card.image === previous.image) {
    delete card.thumbhash;
  } else if (!decodeThumbhash(card.thumbhash)) {
    return NextResponse.json(null, { status: 400 });
  }
  await updateCardDesign(id, card);
  revalidateCardPages();
  if (card.image && previous.image !== card.image) {
    await deleteBlob(previous.image);
  }
  return NextResponse.json(null, { status: 200 });
});

export const PATCH = auth(async function PATCH(req: NextAuthRequest) {
  if (!req.auth) return NextResponse.json(null, { status: 401 });
  const id = req.nextUrl.searchParams.get("id");
  const status = req.nextUrl.searchParams.get("status");
  if (!id || !status) return NextResponse.json(null, { status: 400 });
  await changeCardDesignStatus(id, status);
  revalidateCardPages();
  return NextResponse.json(null, { status: 200 });
});

export const DELETE = auth(async function DELETE(req: NextAuthRequest) {
  if (!req.auth) return NextResponse.json(null, { status: 401 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json(null, { status: 400 });
  const previous = await fetchCardDesign(id);
  await deleteCardDesign(id);
  revalidateCardPages();
  if (previous) {
    await deleteBlob(previous.image);
  }
  return NextResponse.json(null, { status: 200 });
});
