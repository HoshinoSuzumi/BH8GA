import React, { SVGProps } from "react";

export function TablerSnowflake(props: SVGProps<SVGSVGElement>) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" {...props}>
      <path
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth="2"
        d="M10 4l2 1l2-1m-2-2v6.5l3 1.72m2.928-3.952l.134 2.232l1.866 1.232m.804-2.732l-5.629 3.25v3.464m3.825 1.986l-1.866 1.232l-.134 2.232m2.8-.732l-5.629-3.25l-3 1.732m-2-1.732l-3-1.732l-5.629 3.25m2.8.732l-.134-2.232l-1.866-1.232m.804-4.732l5.629 3.25v-3.464m-3.825-1.986l1.866-1.232l.134-2.232m-2.8.732l5.629 3.25l3-1.732M10 20l2-1l2 1m-2 2v-6.5"
      />
    </svg>
  );
}

export default TablerSnowflake;
