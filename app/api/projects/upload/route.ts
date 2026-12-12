import { PROJECT_ICON_PREFIX } from "@/lib/blob-config";
import { imageUploadHandler } from "@/lib/image-upload";

export const POST = imageUploadHandler(PROJECT_ICON_PREFIX);
