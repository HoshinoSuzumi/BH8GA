import type { SVGProps } from "react";

export function TablerArrowRight(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        d="M5 12h14m-6 6l6 -6m-6 -6l6 6"
      />
    </svg>
  );
}

export default TablerArrowRight;
