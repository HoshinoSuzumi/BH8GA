import type { Metadata, Viewport } from "next";
import "lenis/dist/lenis.css";
import "./globals.css";
import { ReactNode } from "react";
import { noto_sc } from "@/app/[locale]/fonts";
import { PaperEffects } from "./PaperEffects";
import { ActionBar } from "@/app/[locale]/ActionBar";
import { Providers, RouteContent } from "@/app/[locale]/providers";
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
  maximumScale: 1,
  userScalable: false,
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
  const messages = await getMessages({ locale });

  // noinspection HtmlRequiredTitleElement
  return (
    <html lang={locale} suppressHydrationWarning>
      <head>
        <link rel="me" href="https://mas.uniiem.com/@HoshinoSuzumi" />
      </head>
      <body className={noto_sc.className}>
        <PaperEffects />
        <a rel="me" href="https://mas.uniiem.com/@HoshinoSuzumi" style={{ display: "none" }}>
          Mastodon
        </a>
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            <ActionBar locale={locale} />
            <RouteContent>{children}</RouteContent>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
