import type { SVGProps } from "react";

export function TablerBroadcast({
  filled = false,
  ...props
}: SVGProps<SVGSVGElement> & { filled?: boolean }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <g
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      >
        <path d="M18.364 19.364a9 9 0 1 0 -12.728 0" />
        <path d="M15.536 16.536a5 5 0 1 0 -7.072 0" />
        <circle cx="12" cy="13" r={filled ? "1.6" : "1"} fill={filled ? "currentColor" : "none"} />
      </g>
    </svg>
  );
}

export default TablerBroadcast;
