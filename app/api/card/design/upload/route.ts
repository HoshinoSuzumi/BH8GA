import { CARD_IMAGE_PREFIX } from "@/lib/blob-config";
import { imageUploadHandler } from "@/lib/image-upload";

export const POST = imageUploadHandler(CARD_IMAGE_PREFIX);
