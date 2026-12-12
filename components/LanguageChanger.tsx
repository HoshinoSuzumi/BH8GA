"use client";

import type { Selection } from "@heroui/react";
import { Button, Dropdown } from "@heroui/react";
import RiTranslate2 from "@/components/Icons/RiTranslate2";
import { usePathname, useRouter } from "@/navigation";
import { useTranslations } from "next-intl";

export const LanguageChanger = ({ locale }: { locale: string }) => {
  const router = useRouter();
  const pathname = usePathname();
  const t = useTranslations("menu");

  const changeLocale = (keys: Selection) => {
    if (keys === "all") return;

    const nextLocale = Array.from(keys)[0]?.toString();
    if (nextLocale && nextLocale !== locale) {
      router.push(pathname, { locale: nextLocale });
    }
  };

  return (
    <Dropdown>
      <Button aria-label={t("language")} isIconOnly variant="ghost">
        <RiTranslate2 aria-hidden="true" />
        <span className="sm:hidden">{t("language")}</span>
      </Button>
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu
          aria-label={t("language")}
          disallowEmptySelection
          selectedKeys={[locale]}
          selectionMode="single"
          onSelectionChange={changeLocale}
        >
          {[
            { id: "zh", label: "简体中文" },
            { id: "en", label: "English" },
            { id: "ja", label: "日本語" },
          ].map(({ id, label }) => (
            <Dropdown.Item id={id} key={id} textValue={label}>
              <Dropdown.ItemIndicator />
              {label}
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
};
