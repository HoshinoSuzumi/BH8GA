"use client";

import ThumbImage from "@/components/ThumbImage";
import type { FormEvent, ReactNode } from "react";
import { useState } from "react";
import { Button, Card, Input, Label, Modal, TextArea, TextField } from "@heroui/react";
import TablerCards from "@/components/Icons/TablerCards";
import TablerGift from "@/components/Icons/TablerGift";
import TablerId from "@/components/Icons/TablerId";
import TablerUser from "@/components/Icons/TablerUser";
import TablerDeviceMobile from "@/components/Icons/TablerDeviceMobile";
import TablerMailPin from "@/components/Icons/TablerMailPin";
import TablerMailFast from "@/components/Icons/TablerMailFast";
import { CardDesignWithImageUrl } from "@/app/actions/types";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";

const ExchangeField = ({
  icon,
  label,
  name,
  type = "text",
}: {
  icon: ReactNode;
  label: string;
  name: string;
  type?: string;
}) => (
  <TextField fullWidth name={name} type={type}>
    <Label>{label}</Label>
    <span className="relative block">
      <Input className="pr-10" />
      <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted">
        {icon}
      </span>
    </span>
  </TextField>
);

export const CardDetail = ({
  card,
  isOpen,
  onClose,
}: {
  card: CardDesignWithImageUrl;
  isOpen: boolean;
  onClose: () => void;
}) => {
  const [isExchangeOpen, setIsExchangeOpen] = useState(false);
  const formattedNo = String(card.no || 0).padStart(3, "0");

  const submitExchange = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
  };

  return (
    <>
      <Modal>
        <Modal.Backdrop
          isOpen={isOpen}
          onOpenChange={(open) => {
            if (!open) onClose();
          }}
        >
          <Modal.Container className="font-sans" size="lg">
            <Modal.Dialog className="sm:max-w-4xl">
              <Modal.Body className="p-4 sm:p-6">
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2">
                  <div className="flex items-start justify-center">
                    <ThumbImage
                      thumbhash={card.thumbhash}
                      alt={card.name || "Empty"}
                      className="aspect-[14/9] w-full rounded-sm border border-[var(--bh-line)] object-cover"
                      height={360}
                      src={card.image_url}
                      unoptimized
                      width={560}
                    />
                  </div>
                  <Card className="rounded-sm border border-[var(--bh-line)] bg-[var(--bh-surface)] px-4 py-3 md:aspect-[14/9]">
                    <ul className="grid grid-cols-2 gap-3.5">
                      <li className="col-span-2">
                        <h2 className="text-xs text-[var(--bh-muted)]">
                          卡面 <span className="tabular-nums">#{formattedNo}</span>
                        </h2>
                        <p className="mt-0.5 text-sm font-semibold text-[var(--bh-ink)]">
                          {card.name}
                          {card.status === "paused" ? (
                            <span className="text-xs text-warning"> (监修中)</span>
                          ) : null}
                          {card.status === "disabled" ? (
                            <span className="text-xs text-[var(--bh-muted)]"> (交付中)</span>
                          ) : null}
                        </p>
                      </li>
                      <li>
                        <h2 className="text-xs text-[var(--bh-muted)]">启用日期</h2>
                        <p className="mt-0.5 text-xs tabular-nums text-[var(--bh-ink-2)]">
                          {dayjs(card.create_at)
                            .tz(DEFAULT_TIME_ZONE)
                            .format("YYYY-MM-DD HH:mm:ss")}
                        </p>
                      </li>
                      <li>
                        <h2 className="text-xs text-[var(--bh-muted)]">印刷批次 / 张数</h2>
                        <p className="mt-0.5 text-xs tabular-nums text-[var(--bh-ink-2)]">
                          1 / 100
                        </p>
                      </li>
                      <li className="relative col-span-2 overflow-hidden">
                        <h2 className="text-xs text-[var(--bh-muted)]">描述</h2>
                        <p className="mt-0.5 text-sm leading-relaxed text-[var(--bh-ink-2)]">
                          {card.description}
                        </p>
                      </li>
                    </ul>
                  </Card>
                </div>
              </Modal.Body>
              <Modal.Footer>
                <Button slot="close" variant="secondary">
                  关闭
                </Button>
                <Button
                  isDisabled={card.status !== "enabled"}
                  onPress={() => setIsExchangeOpen(true)}
                >
                  <TablerCards className="text-lg" />
                  {card.status === "enabled"
                    ? "交换卡片"
                    : card.status === "paused"
                      ? "暂停换卡"
                      : "未启用"}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
      <Modal>
        <Modal.Backdrop isOpen={isExchangeOpen} onOpenChange={setIsExchangeOpen} variant="blur">
          <Modal.Container className="font-sans">
            <Modal.Dialog>
              <Modal.CloseTrigger aria-label="关闭换卡表单" />
              <Modal.Header className="flex flex-col gap-1">
                <Modal.Heading>与 BH8GA 换卡</Modal.Heading>
                <p className="flex items-center gap-1 text-xs tabular-nums text-[var(--bh-muted)]">
                  <TablerGift className="inline text-base" />
                  <span>
                    卡面 #{formattedNo}: {card.name}
                  </span>
                </p>
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
                <form className="contents" id="exchange-form" onSubmit={submitExchange}>
                  <div className="flex gap-3">
                    <ExchangeField
                      icon={<TablerId className="text-2xl" />}
                      label="呼号"
                      name="callsign"
                    />
                    <ExchangeField
                      icon={<TablerUser className="text-2xl" />}
                      label="收件人"
                      name="recipient"
                    />
                  </div>
                  <div className="flex gap-3">
                    <ExchangeField
                      icon={<TablerDeviceMobile className="text-2xl" />}
                      label="收件电话"
                      name="phone"
                      type="tel"
                    />
                    <ExchangeField
                      icon={<TablerMailPin className="text-2xl" />}
                      label="邮编"
                      name="postalCode"
                    />
                  </div>
                  <TextField fullWidth name="address">
                    <Label>收件地址</Label>
                    <TextArea rows={3} />
                  </TextField>
                </form>
              </Modal.Body>
              <Modal.Footer>
                <Button slot="close" type="button" variant="secondary">
                  取消
                </Button>
                <Button form="exchange-form" type="submit">
                  <TablerMailFast className="text-lg" />
                  提交
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>
    </>
  );
};
