import "./Footer.scss";
import dayjs from "@/app/dayjs";
import { FooterSignatureAuth } from "@/components/FooterSignatureAuth";

export const Footer = () => {
  const year = dayjs().tz().format("YYYY");

  return (
    <footer
      data-route-enter="footer"
      className="site-footer mt-16 border-t border-[var(--bh-line)] pt-5 pb-8"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--bh-muted)]">
        <p>&copy; {year} Timothy Yin</p>
        <FooterSignatureAuth />
      </div>
    </footer>
  );
};
