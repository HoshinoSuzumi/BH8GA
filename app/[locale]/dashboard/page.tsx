import { Card } from "@heroui/react";
import { Link } from "@/navigation";
import { getTranslations } from "next-intl/server";
import TablerMailFast from "@/components/Icons/TablerMailFast";
import TablerCards from "@/components/Icons/TablerCards";
import TablerArrowsExchange from "@/components/Icons/TablerArrowsExchange";
import TablerBoxSeam from "@/components/Icons/TablerBoxSeam";
import TablerArticle from "@/components/Icons/TablerArticle";
import TablerSnowflake from "@/components/Icons/TablerSnowflake";

export default async function Page() {
  const t = await getTranslations("dash.overview");

  const modules = [
    {
      href: "/dashboard/send-card",
      title: t("send_card.title"),
      description: t("send_card.description"),
      icon: <TablerMailFast className="text-2xl" />,
    },
    {
      href: "/dashboard/card-designs",
      title: t("card_designs.title"),
      description: t("card_designs.description"),
      icon: <TablerCards className="text-2xl" />,
    },
    {
      href: "/dashboard/exchanges",
      title: t("exchanges.title"),
      description: t("exchanges.description"),
      icon: <TablerArrowsExchange className="text-2xl" />,
    },
    {
      href: "/dashboard/projects",
      title: t("projects.title"),
      description: t("projects.description"),
      icon: <TablerBoxSeam className="text-2xl" />,
    },
    {
      href: "/dashboard/posts",
      title: t("posts.title"),
      description: t("posts.description"),
      icon: <TablerArticle className="text-2xl" />,
    },
    {
      href: "/dashboard/atmosphere",
      title: t("atmosphere.title"),
      description: t("atmosphere.description"),
      icon: <TablerSnowflake className="text-2xl" />,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">{t("page_title")}</h1>
        <p className="mt-1 text-sm text-neutral-500">{t("subtitle")}</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {modules.map((module) => (
          <Link key={module.href} href={module.href} className="block">
            <Card className="h-full transition hover:border-primary-400">
              <Card.Header className="flex-row items-center gap-3">
                <span className="text-primary-500">{module.icon}</span>
                <h2 className="text-base font-semibold">{module.title}</h2>
              </Card.Header>
              <Card.Content className="text-sm text-neutral-500">{module.description}</Card.Content>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
