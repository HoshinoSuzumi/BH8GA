"use client";

import { Breadcrumbs } from "@heroui/react";

type Breadcrumb = {
  name: string;
  href?: string;
};

export const Breads = ({ breadcrumbs }: { breadcrumbs: Breadcrumb[] }) => {
  return (
    <Breadcrumbs>
      {breadcrumbs.map((breadcrumb, index) => (
        <Breadcrumbs.Item key={`${breadcrumb.href || "current"}-${index}`} href={breadcrumb.href}>
          {breadcrumb.name}
        </Breadcrumbs.Item>
      ))}
    </Breadcrumbs>
  );
};
