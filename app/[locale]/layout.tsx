import type { Metadata, Viewport } from "next";
import "lenis/dist/lenis.css";
import "./globals.css";
import { ReactNode, Suspense } from "react";
import { jetbrains_mono, noto_sc, rubik, saira } from "@/app/[locale]/fonts";
import { ActionBar } from "@/app/[locale]/ActionBar";
import { NavigationProgress } from "@/components/NavigationProgress";
import { OrganicBackdrop } from "@/components/OrganicBackdrop";
import { RainBackdrop } from "@/components/RainBackdrop";
import { SnowfallBackdrop } from "@/components/SnowfallBackdrop";
import { Providers, RouteContent } from "@/app/[locale]/providers";
import { getStoredAtmosphere } from "@/lib/atmosphere-store";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, setRequestLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { locales } from "@/navigation";

export const metadata: Metadata = {
  metadataBase: new URL("https://bh8.ga"),
  title: { default: "Timothy Yin", template: "%s - Timothy Yin" },
  description: `BH8GA's bio and QSOs.`,
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

export function generateStaticParams() {
  // Builds without database credentials defer generation until the first request.
  return process.env.POSTGRES_URL ? locales.map((locale) => ({ locale })) : [];
}

export default async function RootLayout({
  children,
  params,
}: Readonly<{
  children: ReactNode;
  params: Promise<{ locale: string }>;
}>) {
  const { locale } = await params;

  if (!locales.includes(locale)) {
    notFound();
  }

  setRequestLocale(locale);
  const [messages, atmosphere] = await Promise.all([
    getMessages({ locale }),
    getStoredAtmosphere(),
  ]);

  return (
    <html
      lang={locale}
      className={`${noto_sc.variable} ${rubik.variable} ${saira.variable} ${jetbrains_mono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <link rel="me" href="https://mas.uniiem.com/@HoshinoSuzumi" />
        <link rel="preconnect" href="https://embed.music.apple.com" />
        <link rel="dns-prefetch" href="https://embed.music.apple.com" />
      </head>
      <body className="font-sans antialiased">
        <a rel="me" href="https://mas.uniiem.com/@HoshinoSuzumi" style={{ display: "none" }}>
          Mastodon
        </a>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            <Suspense fallback={null}>
              <NavigationProgress />
            </Suspense>
            <OrganicBackdrop />
            <SnowfallBackdrop
              enabled={atmosphere.snowfall.enabled}
              intensity={atmosphere.snowfall.intensity}
              maxAccumulation={atmosphere.snowfall.maxAccumulation}
            />
            <RainBackdrop
              enabled={atmosphere.rain.enabled}
              intensity={atmosphere.rain.intensity}
              wind={atmosphere.rain.wind}
              ripples={atmosphere.rain.ripples}
            />
            <ActionBar />
            <RouteContent>{children}</RouteContent>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
