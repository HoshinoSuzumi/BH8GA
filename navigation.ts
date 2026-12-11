import { createNavigation } from "next-intl/navigation";

export const locales = ["zh", "en", "ja"];
export const defaultLocale = "zh";
export const localePrefix: "as-needed" | "always" | "never" = "always";

export const { Link, redirect, usePathname, useRouter } = createNavigation({
  locales,
  defaultLocale,
  localePrefix,
});
