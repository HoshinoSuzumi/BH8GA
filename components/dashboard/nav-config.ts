import type { ComponentType, SVGProps } from "react";
import TablerLayoutDashboard from "@/components/Icons/TablerLayoutDashboard";
import TablerArticle from "@/components/Icons/TablerArticle";
import TablerBoxSeam from "@/components/Icons/TablerBoxSeam";
import TablerId from "@/components/Icons/TablerId";
import TablerMailFast from "@/components/Icons/TablerMailFast";
import TablerCards from "@/components/Icons/TablerCards";
import TablerArrowsExchange from "@/components/Icons/TablerArrowsExchange";
import TablerSnowflake from "@/components/Icons/TablerSnowflake";

export type NavItemId =
  | "overview"
  | "posts"
  | "projects"
  | "bio"
  | "send_card"
  | "card_designs"
  | "exchanges"
  | "atmosphere";

export type NavGroupId = "overview" | "content" | "cards" | "system";

export type DashboardNavItem = {
  id: NavItemId;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  keywords: readonly string[];
};

export type DashboardNavGroup = {
  id: NavGroupId;
  items: readonly DashboardNavItem[];
};

export const DASHBOARD_NAV_GROUPS: readonly DashboardNavGroup[] = [
  {
    id: "overview",
    items: [
      {
        id: "overview",
        href: "/dashboard",
        icon: TablerLayoutDashboard,
        keywords: ["overview", "home", "dashboard", "stats", "概览", "首页", "总览"],
      },
    ],
  },
  {
    id: "content",
    items: [
      {
        id: "posts",
        href: "/dashboard/posts",
        icon: TablerArticle,
        keywords: ["posts", "blog", "articles", "writing", "文章", "博客", "博文"],
      },
      {
        id: "projects",
        href: "/dashboard/projects",
        icon: TablerBoxSeam,
        keywords: ["projects", "portfolio", "works", "作品", "项目"],
      },
      {
        id: "bio",
        href: "/dashboard/bio",
        icon: TablerId,
        keywords: [
          "bio",
          "profile",
          "intro",
          "about",
          "home",
          "homepage",
          "简介",
          "个人简介",
          "首页",
          "关于",
        ],
      },
    ],
  },
  {
    id: "cards",
    items: [
      {
        id: "send_card",
        href: "/dashboard/send-card",
        icon: TablerMailFast,
        keywords: ["send", "qsl", "card", "mail", "发送", "寄卡"],
      },
      {
        id: "card_designs",
        href: "/dashboard/card-designs",
        icon: TablerCards,
        keywords: ["cards", "designs", "qsl", "gallery", "卡面", "卡片"],
      },
      {
        id: "exchanges",
        href: "/dashboard/exchanges",
        icon: TablerArrowsExchange,
        keywords: ["exchanges", "records", "qsl", "换卡", "记录"],
      },
    ],
  },
  {
    id: "system",
    items: [
      {
        id: "atmosphere",
        href: "/dashboard/atmosphere",
        icon: TablerSnowflake,
        keywords: ["atmosphere", "weather", "snow", "rain", "天气", "氛围", "飘雪", "下雨"],
      },
    ],
  },
] as const;

export const DASHBOARD_NAV_ITEMS: readonly DashboardNavItem[] = DASHBOARD_NAV_GROUPS.flatMap(
  (group) => group.items,
);

export function isEditorRoute(pathname: string): boolean {
  return pathname === "/dashboard/posts/new" || /^\/dashboard\/posts\/[^/]+$/.test(pathname);
}

export function getActiveNavItem(pathname: string): DashboardNavItem | undefined {
  return [...DASHBOARD_NAV_ITEMS]
    .filter((item) =>
      item.href === "/dashboard"
        ? pathname === "/dashboard"
        : pathname === item.href || pathname.startsWith(`${item.href}/`),
    )
    .sort((a, b) => b.href.length - a.href.length)[0];
}
