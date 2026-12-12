"use client";

import "./auth-components.scss";
import { Avatar, Button, Dropdown, Header, Separator } from "@heroui/react";
import { fetchAuth, handleSignOut } from "@/app/actions/auths";
import { useEffect, useState } from "react";
import type { Session } from "next-auth";
import { noto_sc } from "@/app/[locale]/fonts";
import { useTranslations } from "next-intl";
import { signIn } from "next-auth/react";
import TablerLogin2 from "@/components/Icons/TablerLogin2";
import TablerLayoutDashboard from "@/components/Icons/TablerLayoutDashboard";
import TablerLogout from "@/components/Icons/TablerLogout";
import TablerMailFast from "@/components/Icons/TablerMailFast";

export function SignIn() {
  const t = useTranslations();
  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    fetchAuth().then(setSession);
  }, []);

  if (!session) {
    return (
      <form action={() => signIn()}>
        <Button aria-label={t("menu.sign_in")} isIconOnly type="submit" variant="ghost">
          <TablerLogin2 aria-hidden="true" />
          <span className="sm:hidden">{t("menu.sign_in")}</span>
        </Button>
      </form>
    );
  }

  const name = session.user?.name || session.user?.email || t("menu.account");
  const initials = name.slice(0, 2).toUpperCase();

  return (
    <Dropdown>
      <Button aria-label={name} isIconOnly variant="ghost">
        <Avatar className="size-6 rounded-full" size="sm">
          <Avatar.Image alt={name} src={session.user?.image || undefined} />
          <Avatar.Fallback>{initials}</Avatar.Fallback>
        </Avatar>
        <span className="truncate sm:hidden">{name}</span>
      </Button>
      <Dropdown.Popover placement="bottom end" className={`min-w-[240px] ${noto_sc.className}`}>
        <Dropdown.Menu aria-label={t("menu.account")}>
          <Dropdown.Item id="profile" textValue={name}>
            <div>
              <p className="text-xs font-semibold opacity-60">{t("menu.signed_in_as")}</p>
              <p className="text-sm">{session.user?.email}</p>
            </div>
          </Dropdown.Item>
          <Dropdown.Item id="send-card" href="/dashboard/send-card" textValue={t("menu.send-card")}>
            <TablerMailFast className="text-lg" />
            {t("menu.send-card")}
          </Dropdown.Item>
          <Dropdown.Item id="dashboard" href="/dashboard" textValue={t("menu.dashboard")}>
            <TablerLayoutDashboard className="text-lg" />
            {t("menu.dashboard")}
          </Dropdown.Item>
          <Separator />
          <Dropdown.Section>
            <Header>{t("menu.account")}</Header>
            <Dropdown.Item
              id="logout"
              textValue={t("menu.sign_out")}
              variant="danger"
              onAction={async () => {
                await handleSignOut();
                setSession(null);
              }}
            >
              <TablerLogout className="text-lg" />
              {t("menu.sign_out")}
            </Dropdown.Item>
          </Dropdown.Section>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
