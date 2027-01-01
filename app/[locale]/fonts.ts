import { JetBrains_Mono, Noto_Sans_SC, Pacifico, Rubik, Saira } from "next/font/google";

export const jetbrains_mono = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-jetbrains-mono",
});

export const noto_sc = Noto_Sans_SC({
  subsets: ["latin"],
  display: "swap",
  variable: "--noto",
});

export const rubik = Rubik({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-rubik",
});

export const saira = Saira({
  subsets: ["latin"],
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-saira",
});

export const pacifico = Pacifico({
  subsets: ["latin"],
  display: "swap",
  weight: "400",
  variable: "--font-pacifico",
});
