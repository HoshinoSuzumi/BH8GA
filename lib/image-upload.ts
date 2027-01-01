import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import type { NextAuthRequest } from "next-auth";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { assertApiAdmin } from "@/lib/auth-guards";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_SIZE } from "@/lib/blob-config";
import { verifySameOrigin } from "@/lib/request-security";

export function imageUploadHandler(prefix: string) {
  return auth(async function POST(req: NextAuthRequest) {
    const denied = assertApiAdmin(req.auth);
    if (denied) return denied;
    if (!verifySameOrigin(req)) {
      return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
    }

    try {
      const body = (await req.json()) as HandleUploadBody;
      const response = await handleUpload({
        body,
        request: req,
        onBeforeGenerateToken: async (pathname) => {
          if (
            !pathname.startsWith(prefix) ||
            !/^[a-zA-Z0-9_-]+(?:\.[a-zA-Z0-9]+)?$/.test(pathname.slice(prefix.length))
          ) {
            throw new Error("Invalid upload pathname");
          }
          return {
            allowedContentTypes: ALLOWED_IMAGE_TYPES,
            maximumSizeInBytes: MAX_IMAGE_SIZE,
            addRandomSuffix: true,
            allowOverwrite: false,
            cacheControlMaxAge: 30 * 24 * 60 * 60,
            validUntil: Date.now() + 60 * 60 * 1000,
          };
        },
      });
      return NextResponse.json(response);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "Upload failed";
      return NextResponse.json({ error: message }, { status: 400 });
    }
  });
}
