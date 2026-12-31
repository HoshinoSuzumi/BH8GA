"use client";

import {
  Button,
  Drawer,
  Header,
  Label,
  ListBox,
  ScrollShadow,
  useOverlayState,
} from "@heroui/react";
import { ReactNode } from "react";
import { usePathname, useRouter } from "@/navigation";
import { useTranslations } from "next-intl";
import TablerLayoutDashboard from "@/components/Icons/TablerLayoutDashboard";
import TablerMailFast from "@/components/Icons/TablerMailFast";
import TablerCards from "@/components/Icons/TablerCards";
import TablerArrowsExchange from "@/components/Icons/TablerArrowsExchange";
import TablerBoxSeam from "@/components/Icons/TablerBoxSeam";
import TablerArticle from "@/components/Icons/TablerArticle";
import TablerBuildingBroadcastTower from "@/components/Icons/TablerBuildingBroadcastTower";
import TablerMenu2 from "@/components/Icons/TablerMenu2";
import TablerSnowflake from "@/components/Icons/TablerSnowflake";

type NavItem = { key: string; label: string; icon: ReactNode };
type NavGroup = { key: string; title: string; items: NavItem[] };

export function DashboardShell({ children }: { children: ReactNode }) {
  const t = useTranslations("dash.nav");
  const pathname = usePathname();
  const router = useRouter();
  const drawer = useOverlayState();

  const groups: NavGroup[] = [
    {
      key: "overview",
      title: t("groups.overview"),
      items: [
        {
          key: "/dashboard",
          label: t("items.overview"),
          icon: <TablerLayoutDashboard className="text-lg" />,
        },
      ],
    },
    {
      key: "cards",
      title: t("groups.cards"),
      items: [
        {
          key: "/dashboard/send-card",
          label: t("items.send_card"),
          icon: <TablerMailFast className="text-lg" />,
        },
        {
          key: "/dashboard/card-designs",
          label: t("items.card_designs"),
          icon: <TablerCards className="text-lg" />,
        },
        {
          key: "/dashboard/exchanges",
          label: t("items.exchanges"),
          icon: <TablerArrowsExchange className="text-lg" />,
        },
      ],
    },
    {
      key: "content",
      title: t("groups.content"),
      items: [
        {
          key: "/dashboard/projects",
          label: t("items.projects"),
          icon: <TablerBoxSeam className="text-lg" />,
        },
        {
          key: "/dashboard/posts",
          label: t("items.posts"),
          icon: <TablerArticle className="text-lg" />,
        },
      ],
    },
    {
      key: "system",
      title: t("groups.system"),
      items: [
        {
          key: "/dashboard/atmosphere",
          label: t("items.atmosphere"),
          icon: <TablerSnowflake className="text-lg" />,
        },
        {
          key: "/",
          label: t("items.home"),
          icon: <TablerBuildingBroadcastTower className="text-lg" />,
        },
      ],
    },
  ];

  const activeKey = groups
    .flatMap((group) => group.items)
    .map((item) => item.key)
    .filter((key) =>
      key === "/" ? pathname === "/" : pathname === key || pathname.startsWith(`${key}/`),
    )
    .sort((first, second) => second.length - first.length)[0];

  const navigate = (key: string) => {
    drawer.close();
    router.push(key);
  };

  const navigation = (
    <ListBox
      aria-label={t("title")}
      className="w-full"
      selectionMode="none"
      onAction={(key) => navigate(String(key))}
    >
      {groups.map((group) => (
        <ListBox.Section key={group.key}>
          <Header>{group.title}</Header>
          {group.items.map((item) => (
            <ListBox.Item
              key={item.key}
              id={item.key}
              textValue={item.label}
              onHoverStart={() => router.prefetch(item.key)}
              onFocus={() => router.prefetch(item.key)}
              className={
                item.key === activeKey
                  ? "bg-neutral-200 font-medium dark:bg-neutral-800"
                  : undefined
              }
            >
              {item.icon}
              <Label>{item.label}</Label>
            </ListBox.Item>
          ))}
        </ListBox.Section>
      ))}
    </ListBox>
  );

  return (
    <div className="min-h-screen pt-16 font-sans">
      <div className="sticky top-16 z-30 flex items-center gap-2 border-b border-neutral-200 bg-neutral-50 px-4 py-2 md:hidden dark:border-neutral-800 dark:bg-neutral-900">
        <Button isIconOnly aria-label={t("menu")} variant="ghost" onPress={drawer.open}>
          <TablerMenu2 className="text-xl" />
        </Button>
        <span className="text-sm font-medium">{t("title")}</span>
      </div>

      <aside className="fixed bottom-0 left-0 top-16 hidden w-60 flex-col border-r border-neutral-200 bg-neutral-50 md:flex dark:border-neutral-800 dark:bg-neutral-900">
        <ScrollShadow className="flex-1 overflow-y-auto p-3" hideScrollBar>
          {navigation}
        </ScrollShadow>
      </aside>

      <div className="md:pl-60">
        <div data-dashboard-content className="mx-auto w-full max-w-[1280px] p-4 md:p-8">
          {children}
        </div>
      </div>

      <Drawer state={drawer}>
        <Drawer.Backdrop>
          <Drawer.Content placement="left">
            <Drawer.Dialog>
              <Drawer.CloseTrigger />
              <Drawer.Header>
                <Drawer.Heading>{t("title")}</Drawer.Heading>
              </Drawer.Header>
              <Drawer.Body>{navigation}</Drawer.Body>
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </div>
  );
}

export default DashboardShell;
