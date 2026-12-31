import createMiddleware from "next-intl/middleware";
import { defaultLocale, localePrefix, locales } from "./navigation";

export default createMiddleware({
  locales,
  localePrefix,
  defaultLocale,
  localeDetection: true,
  localeCookie: false,
  alternateLinks: false,
});

export const config = {
  matcher: ["/((?!api|_next|.*\\..*).*)"],
};
