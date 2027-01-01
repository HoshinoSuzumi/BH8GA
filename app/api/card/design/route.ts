import { revalidatePath } from "next/cache";
import type { NextAuthRequest } from "next-auth";
import { NextResponse } from "next/server";
import {
  changeCardDesignStatus,
  deleteCardDesign,
  fetchAllCardDesigns,
  fetchCardDesign,
  fetchCardDesigns,
  newCardDesign,
  updateCardDesign,
} from "@/app/actions/card";
import type { CardDesignUpdate, NewCardDesign } from "@/app/actions/types";
import { auth } from "@/auth";
import { assertApiAdmin, isAdminSession } from "@/lib/auth-guards";
import { deleteBlob, toSignedBlobUrl } from "@/lib/blob";
import { verifySameOrigin } from "@/lib/request-security";
import { decodeThumbhash } from "@/lib/thumbhash";

const VALID_CARD_STATUSES = new Set(["enabled", "paused", "disabled"]);

function revalidateCardPages() {
  revalidatePath("/[locale]", "page");
  revalidatePath("/[locale]/gallery", "page");
}

function parseOptionalCardNo(raw: unknown): number | undefined | null {
  if (raw === undefined || raw === null || raw === "") {
    return undefined;
  }
  const value = typeof raw === "number" ? raw : Number(String(raw).trim());
  if (!Number.isSafeInteger(value) || value < 0) {
    return null;
  }
  return value;
}

export const GET = auth(async function GET(req: NextAuthRequest) {
  const admin = isAdminSession(req.auth);
  const designs = admin ? await fetchAllCardDesigns() : await fetchCardDesigns();
  const cards = await Promise.all(
    designs.map(async (design) => ({
      ...design,
      image_url: await toSignedBlobUrl(design.image),
    })),
  );
  return NextResponse.json(cards, {
    headers: { "Cache-Control": "private, no-store" },
  });
});

export const POST = auth(async function POST(req: NextAuthRequest) {
  const denied = assertApiAdmin(req.auth);
  if (denied) return denied;
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const description = typeof body.description === "string" ? body.description : "";
  const image = typeof body.image === "string" ? body.image.trim() : "";
  const thumbhash = typeof body.thumbhash === "string" ? body.thumbhash.trim() : "";

  if (!id || !name || !image || !decodeThumbhash(thumbhash)) {
    return NextResponse.json({ error: "Invalid card design fields" }, { status: 400 });
  }

  const no = parseOptionalCardNo(body.no);
  if (no === null) {
    return NextResponse.json({ error: "Invalid card number" }, { status: 400 });
  }

  let status: string | undefined;
  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !VALID_CARD_STATUSES.has(body.status)) {
      return NextResponse.json({ error: "Invalid card status" }, { status: 400 });
    }
    status = body.status;
  }

  const payload: NewCardDesign = {
    id,
    name,
    description,
    image,
    thumbhash,
    ...(no !== undefined ? { no } : {}),
    ...(status !== undefined ? { status } : {}),
  };

  await newCardDesign(payload);
  revalidateCardPages();
  return NextResponse.json(null, { status: 201 });
});

export const PUT = auth(async function PUT(req: NextAuthRequest) {
  const denied = assertApiAdmin(req.auth);
  if (denied) return denied;
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const previous = await fetchCardDesign(id);
  if (!previous) return NextResponse.json(null, { status: 404 });

  const update: CardDesignUpdate = {};

  if (body.no !== undefined) {
    const no = parseOptionalCardNo(body.no);
    if (no === null || no === undefined) {
      return NextResponse.json({ error: "Invalid card number" }, { status: 400 });
    }
    update.no = no;
  }

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || !body.name.trim()) {
      return NextResponse.json({ error: "Invalid card name" }, { status: 400 });
    }
    update.name = body.name.trim();
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string") {
      return NextResponse.json({ error: "Invalid description" }, { status: 400 });
    }
    update.description = body.description;
  }

  if (body.status !== undefined) {
    if (typeof body.status !== "string" || !VALID_CARD_STATUSES.has(body.status)) {
      return NextResponse.json({ error: "Invalid card status" }, { status: 400 });
    }
    update.status = body.status;
  }

  let nextImage: string | undefined;
  if (body.image !== undefined) {
    if (typeof body.image !== "string" || !body.image.trim()) {
      return NextResponse.json({ error: "Invalid image" }, { status: 400 });
    }
    nextImage = body.image.trim();
    update.image = nextImage;
  }

  if (nextImage !== undefined && nextImage !== previous.image) {
    const thumbhash = typeof body.thumbhash === "string" ? body.thumbhash.trim() : "";
    if (!decodeThumbhash(thumbhash)) {
      return NextResponse.json({ error: "Invalid thumbhash" }, { status: 400 });
    }
    update.thumbhash = thumbhash;
  }

  await updateCardDesign(id, update);
  revalidateCardPages();
  if (nextImage && previous.image !== nextImage) {
    await deleteBlob(previous.image);
  }
  return NextResponse.json(null, { status: 200 });
});

export const PATCH = auth(async function PATCH(req: NextAuthRequest) {
  const denied = assertApiAdmin(req.auth);
  if (denied) return denied;
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  const status = req.nextUrl.searchParams.get("status");
  if (!id || !status || !VALID_CARD_STATUSES.has(status)) {
    return NextResponse.json({ error: "Invalid id or status" }, { status: 400 });
  }

  await changeCardDesignStatus(id, status);
  revalidateCardPages();
  return NextResponse.json(null, { status: 200 });
});

export const DELETE = auth(async function DELETE(req: NextAuthRequest) {
  const denied = assertApiAdmin(req.auth);
  if (denied) return denied;
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
  }

  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

  const previous = await fetchCardDesign(id);
  await deleteCardDesign(id);
  revalidateCardPages();
  if (previous) {
    await deleteBlob(previous.image);
  }
  return NextResponse.json(null, { status: 200 });
});
