import type { SVGProps } from "react";

export function TablerArrowUp(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="1.8"
        d="M12 5v14m6 -8l-6 -6m-6 6l6 -6"
      />
    </svg>
  );
}

export default TablerArrowUp;
