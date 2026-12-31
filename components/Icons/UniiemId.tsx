import { useId, type SVGProps } from "react";

export function UniiemId(props: SVGProps<SVGSVGElement>) {
  const accentClipId = useId();

  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 64 64" {...props}>
      <g transform="translate(32 32) scale(0.0518043844856661) translate(-598.68 -296)">
        <defs>
          <clipPath id={accentClipId}>
            <path d="M-100 240 L350 -30 V-140 H-100Z" />
          </clipPath>
        </defs>
        <g fill="none" strokeWidth="132" strokeLinecap="round">
          <path
            stroke="currentColor"
            d="M218.39188166079038 0 L81.36743795976531 376.4715649818976 A160.6 160.6 0 0 0 383.1967077561991 486.32843501810237 L524.8338354835488 97.18362483079872 A147.7 147.7 0 0 1 802.419035663706 198.21637516920126 L659.093517483846 592 M802.419035663706 198.21637516920126 C850.0328514531798 67.39849143355036 888.5871811419591 0 977.9845495630118 0 A147.7 147.7 0 0 1 1116.7771496530904 198.21637516920126 L973.4516314732305 592"
          />
          <path
            clipPath={`url(#${accentClipId})`}
            stroke="#00C4FF"
            d="M218.39188166079038 0 L81.36743795976531 376.4715649818976"
          />
        </g>
      </g>
    </svg>
  );
}
export default UniiemId;
