import type { SVGProps } from "react";
import { getNowStatusIconDef, type NowStatusIcon } from "@/lib/now-icons";

export function NowStatusIcon({
  icon,
  className = "size-4",
  ...props
}: {
  icon: NowStatusIcon;
} & SVGProps<SVGSVGElement>) {
  const def = getNowStatusIconDef(icon);
  if (!def) return null;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      {...props}
    >
      {def.primitives.map((primitive, index) => {
        if (primitive.tag === "circle") {
          return <circle key={index} {...primitive.attrs} />;
        }
        if (primitive.tag === "rect") {
          return <rect key={index} {...primitive.attrs} />;
        }
        return <path key={index} {...primitive.attrs} />;
      })}
    </svg>
  );
}
