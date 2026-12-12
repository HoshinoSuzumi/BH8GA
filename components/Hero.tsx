import "./Hero.scss";
import { pacifico } from "@/app/[locale]/fonts";
import { ReactNode } from "react";

export function HeroFrame({ children }: { children: ReactNode }) {
  return (
    <div className="hero flex h-96 w-full flex-col items-center justify-center">{children}</div>
  );
}

export default function Hero({
  title,
  subtitle,
}: {
  title: ReactNode | string;
  subtitle?: ReactNode | string;
}) {
  return (
    <HeroFrame>
      {title}
      {subtitle}
      <h2 className={`mt-6 text-2xl relative ${pacifico.className}`}>Let&apos;s get hands dirty</h2>
    </HeroFrame>
  );
}
