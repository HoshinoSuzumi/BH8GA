import { createNavigation } from "next-intl/navigation";

export const locales = ["zh", "en"];
export const defaultLocale = "en";
export const localePrefix: "as-needed" | "always" | "never" = "never";

export const { Link, redirect, usePathname, useRouter } = createNavigation({
  locales,
  defaultLocale,
  localePrefix,
});
