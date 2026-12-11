"use client";

import type { Selection } from "@heroui/react";
import { Button, Dropdown } from "@heroui/react";
import RiTranslate2 from "@/components/Icons/RiTranslate2";
import { usePathname, useRouter } from "@/navigation";
import { useState } from "react";

export const LanguageChanger = ({ locale }: { locale: string }) => {
  const router = useRouter();
  const pathname = usePathname();
  const [selectedKeys, setSelectedKeys] = useState<Selection>(new Set([locale]));

  const changeLocale = (keys: Selection) => {
    setSelectedKeys(keys);
    if (keys === "all") return;

    const nextLocale = Array.from(keys)[0]?.toString();
    if (nextLocale) {
      router.push(pathname, { locale: nextLocale });
    }
  };

  return (
    <Dropdown>
      <Button aria-label="Change language" isIconOnly variant="ghost">
        <RiTranslate2 className="text-xl" />
      </Button>
      <Dropdown.Popover>
        <Dropdown.Menu
          aria-label="Languages"
          disallowEmptySelection
          selectedKeys={selectedKeys}
          selectionMode="single"
          onSelectionChange={changeLocale}
        >
          {[
            { id: "zh", label: "简体中文" },
            { id: "en", label: "English" },
            { id: "ja", label: "Japanese" },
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
