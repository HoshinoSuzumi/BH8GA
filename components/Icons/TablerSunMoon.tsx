import React, { SVGProps } from "react";

export function TablerSunMoon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <g
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
      >
        <path d="M9.173 14.83a4 4 0 1 1 5.657-5.657" />
        <path d="m11.294 12.707 9.206-9.207" />
        <path d="M12 3v1" />
        <path d="M3 12h1" />
        <path d="m5.6 5.6.7.7" />
        <path d="M13 18.6a4 4 0 0 0 5.6-5.6" />
      </g>
    </svg>
  );
}
export default TablerSunMoon;
