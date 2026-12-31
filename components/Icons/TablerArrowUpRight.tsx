import type { SVGProps } from "react";

export function TablerArrowUpRight(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        d="M17 7l-10 10M8 7h9v9"
      />
    </svg>
  );
}

export default TablerArrowUpRight;
