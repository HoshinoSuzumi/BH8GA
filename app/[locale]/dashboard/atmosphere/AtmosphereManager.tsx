"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Button, Card, Label, Slider, Switch } from "@heroui/react";
import { useRouter } from "@/navigation";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import TablerSnowflake from "@/components/Icons/TablerSnowflake";
import TablerCloudRain from "@/components/Icons/TablerCloudRain";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import TablerReload from "@/components/Icons/TablerReload";
import {
  DEFAULT_ATMOSPHERE,
  RAIN_LIMITS,
  SNOWFALL_LIMITS,
  type AtmosphereConfig,
} from "@/lib/atmosphere";
import { updateAtmosphere } from "./actions";

const SNOW_PRESETS = [
  { key: "light", value: 0.5 },
  { key: "normal", value: 1.0 },
  { key: "brisk", value: 1.4 },
] as const;

const RAIN_PRESETS = [
  { key: "drizzle", value: 0.5 },
  { key: "steady", value: 1.0 },
  { key: "downpour", value: 1.45 },
] as const;

export default function AtmosphereManager({ initialConfig }: { initialConfig: AtmosphereConfig }) {
  const t = useTranslations("dash.atmosphere");
  const router = useRouter();
  const [saved, setSaved] = useState<AtmosphereConfig>(initialConfig);
  const [draft, setDraft] = useState<AtmosphereConfig>(initialConfig);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const snow = draft.snowfall;
  const rain = draft.rain;

  const isDirty =
    snow.enabled !== saved.snowfall.enabled ||
    snow.intensity !== saved.snowfall.intensity ||
    snow.maxAccumulation !== saved.snowfall.maxAccumulation ||
    rain.enabled !== saved.rain.enabled ||
    rain.intensity !== saved.rain.intensity ||
    rain.wind !== saved.rain.wind ||
    rain.ripples !== saved.rain.ripples;

  const isDefault =
    snow.enabled === DEFAULT_ATMOSPHERE.snowfall.enabled &&
    snow.intensity === DEFAULT_ATMOSPHERE.snowfall.intensity &&
    snow.maxAccumulation === DEFAULT_ATMOSPHERE.snowfall.maxAccumulation &&
    rain.enabled === DEFAULT_ATMOSPHERE.rain.enabled &&
    rain.intensity === DEFAULT_ATMOSPHERE.rain.intensity &&
    rain.wind === DEFAULT_ATMOSPHERE.rain.wind &&
    rain.ripples === DEFAULT_ATMOSPHERE.rain.ripples;

  const setSnow = (patch: Partial<AtmosphereConfig["snowfall"]>) => {
    setMessage("");
    setError("");
    setDraft((prev) => ({
      ...prev,
      snowfall: { ...prev.snowfall, ...patch },
    }));
  };

  const setRain = (patch: Partial<AtmosphereConfig["rain"]>) => {
    setMessage("");
    setError("");
    setDraft((prev) => ({
      ...prev,
      rain: { ...prev.rain, ...patch },
    }));
  };

  const handleSave = () => {
    if (isPending) return;
    setMessage("");
    setError("");
    startTransition(async () => {
      const result = await updateAtmosphere(draft);
      if (result.ok) {
        setSaved(result.config);
        setDraft(result.config);
        setMessage(t("saved"));
        window.dispatchEvent(new CustomEvent("bh:atmosphere-change", { detail: result.config }));
        router.refresh();
      } else {
        setError(t(result.error));
      }
    });
  };

  const handleReset = () => {
    setMessage("");
    setError("");
    setDraft(DEFAULT_ATMOSPHERE);
  };

  const windLabel =
    rain.wind === 0
      ? t("rain.wind_vertical")
      : rain.wind < 0
        ? t("rain.wind_left", { deg: Math.abs(rain.wind) })
        : t("rain.wind_right", { deg: rain.wind });

  return (
    <div className="max-w-3xl">
      <DashboardPageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            {isDirty && (
              <span className="mr-1 inline-flex items-center gap-1.5 text-xs text-[var(--bh-muted)]">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--bh-ink)]" />
                <span>{t("unsaved")}</span>
              </span>
            )}
            <Button variant="secondary" isDisabled={isPending || isDefault} onPress={handleReset}>
              <TablerReload className="text-base" />
              {t("reset")}
            </Button>
            <Button isPending={isPending} isDisabled={!isDirty} onPress={handleSave}>
              <TablerDeviceFloppy className="text-lg" />
              {t("save")}
            </Button>
          </>
        }
      />

      <div className="space-y-5">
        {message && (
          <p role="status" className="text-sm text-[var(--bh-rx)]">
            {message}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        {/* Snowfall Card */}
        <Card className="border border-[var(--bh-line)] bg-[var(--bh-surface)] shadow-none">
          <Card.Header className="flex-row items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] text-[var(--bh-ink)]">
                <TablerSnowflake className="size-[18px]" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[15px] font-semibold text-[var(--bh-ink)]">
                    {t("snowfall.title")}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--bh-ink-2)]">
                    <span
                      aria-hidden="true"
                      className={`size-1.5 rounded-full ${
                        snow.enabled ? "bg-[var(--bh-rx)]" : "bg-[var(--bh-line-strong)]"
                      }`}
                    />
                    {snow.enabled ? t("enabled") : t("disabled")}
                  </span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--bh-muted)]">
                  {t("snowfall.description")}
                </p>
              </div>
            </div>

            <Switch
              aria-label={t("snowfall.toggle")}
              isSelected={snow.enabled}
              isDisabled={isPending}
              onChange={(checked) => setSnow({ enabled: checked })}
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
          </Card.Header>

          <Card.Content className="space-y-6 border-t border-[var(--bh-line)] pt-5">
            <div
              className={`space-y-6 transition-opacity ${snow.enabled ? "opacity-100" : "opacity-45"}`}
            >
              <div className="space-y-2.5">
                <Slider
                  minValue={SNOWFALL_LIMITS.intensityMin}
                  maxValue={SNOWFALL_LIMITS.intensityMax}
                  step={SNOWFALL_LIMITS.intensityStep}
                  value={snow.intensity}
                  isDisabled={isPending || !snow.enabled}
                  onChange={(val) => {
                    const next = Array.isArray(val) ? val[0] : val;
                    setSnow({ intensity: Math.round(next * 100) / 100 });
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label>{t("snowfall.intensity")}</Label>
                    <span className="font-mono text-xs font-medium tabular-nums text-[var(--bh-ink-2)]">
                      {Math.round(snow.intensity * 100)}%
                    </span>
                  </div>
                  <Slider.Track>
                    <Slider.Fill />
                    <Slider.Thumb />
                  </Slider.Track>
                </Slider>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[var(--bh-muted)]">{t("snowfall.intensity_hint")}</p>
                  <div className="flex items-center gap-1">
                    {SNOW_PRESETS.map((preset) => {
                      const active = Math.abs(snow.intensity - preset.value) < 0.01;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          disabled={isPending || !snow.enabled}
                          onClick={() => setSnow({ intensity: preset.value })}
                          className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            active
                              ? "border-[var(--bh-signal)] bg-[var(--bh-signal)] font-medium text-[var(--bh-bg)]"
                              : "border-[var(--bh-line)] bg-[var(--bh-surface)] text-[var(--bh-item)] hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-item-hover)]"
                          }`}
                        >
                          {t(`snowfall.presets.${preset.key}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Slider
                  minValue={SNOWFALL_LIMITS.accumulationMin}
                  maxValue={SNOWFALL_LIMITS.accumulationMax}
                  step={SNOWFALL_LIMITS.accumulationStep}
                  value={snow.maxAccumulation}
                  isDisabled={isPending || !snow.enabled}
                  onChange={(val) => {
                    const next = Array.isArray(val) ? val[0] : val;
                    setSnow({ maxAccumulation: Math.round(next) });
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label>{t("snowfall.accumulation")}</Label>
                    <span className="font-mono text-xs font-medium tabular-nums text-[var(--bh-ink-2)]">
                      {snow.maxAccumulation} px
                    </span>
                  </div>
                  <Slider.Track>
                    <Slider.Fill />
                    <Slider.Thumb />
                  </Slider.Track>
                </Slider>
                <p className="text-xs text-[var(--bh-muted)]">{t("snowfall.accumulation_hint")}</p>
              </div>
            </div>
          </Card.Content>
        </Card>

        {/* Rain Card */}
        <Card className="border border-[var(--bh-line)] bg-[var(--bh-surface)] shadow-none">
          <Card.Header className="flex-row items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)] text-[var(--bh-ink)]">
                <TablerCloudRain className="size-[18px]" />
              </span>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-[15px] font-semibold text-[var(--bh-ink)]">
                    {t("rain.title")}
                  </h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--bh-ink-2)]">
                    <span
                      aria-hidden="true"
                      className={`size-1.5 rounded-full ${
                        rain.enabled ? "bg-[var(--bh-rx)]" : "bg-[var(--bh-line-strong)]"
                      }`}
                    />
                    {rain.enabled ? t("enabled") : t("disabled")}
                  </span>
                </div>
                <p className="mt-1 text-[13px] leading-relaxed text-[var(--bh-muted)]">
                  {t("rain.description")}
                </p>
              </div>
            </div>

            <Switch
              aria-label={t("rain.toggle")}
              isSelected={rain.enabled}
              isDisabled={isPending}
              onChange={(checked) => setRain({ enabled: checked })}
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
          </Card.Header>

          <Card.Content className="space-y-6 border-t border-[var(--bh-line)] pt-5">
            <div
              className={`space-y-6 transition-opacity ${rain.enabled ? "opacity-100" : "opacity-45"}`}
            >
              <div className="space-y-2.5">
                <Slider
                  minValue={RAIN_LIMITS.intensityMin}
                  maxValue={RAIN_LIMITS.intensityMax}
                  step={RAIN_LIMITS.intensityStep}
                  value={rain.intensity}
                  isDisabled={isPending || !rain.enabled}
                  onChange={(val) => {
                    const next = Array.isArray(val) ? val[0] : val;
                    setRain({ intensity: Math.round(next * 100) / 100 });
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label>{t("rain.intensity")}</Label>
                    <span className="font-mono text-xs font-medium tabular-nums text-[var(--bh-ink-2)]">
                      {Math.round(rain.intensity * 100)}%
                    </span>
                  </div>
                  <Slider.Track>
                    <Slider.Fill />
                    <Slider.Thumb />
                  </Slider.Track>
                </Slider>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[var(--bh-muted)]">{t("rain.intensity_hint")}</p>
                  <div className="flex items-center gap-1">
                    {RAIN_PRESETS.map((preset) => {
                      const active = Math.abs(rain.intensity - preset.value) < 0.01;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          disabled={isPending || !rain.enabled}
                          onClick={() => setRain({ intensity: preset.value })}
                          className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                            active
                              ? "border-[var(--bh-signal)] bg-[var(--bh-signal)] font-medium text-[var(--bh-bg)]"
                              : "border-[var(--bh-line)] bg-[var(--bh-surface)] text-[var(--bh-item)] hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-item-hover)]"
                          }`}
                        >
                          {t(`rain.presets.${preset.key}`)}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <Slider
                  minValue={RAIN_LIMITS.windMin}
                  maxValue={RAIN_LIMITS.windMax}
                  step={RAIN_LIMITS.windStep}
                  value={rain.wind}
                  isDisabled={isPending || !rain.enabled}
                  onChange={(val) => {
                    const next = Array.isArray(val) ? val[0] : val;
                    setRain({ wind: Math.round(next) });
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <Label>{t("rain.wind")}</Label>
                    <span className="font-mono text-xs font-medium tabular-nums text-[var(--bh-ink-2)]">
                      {windLabel}
                    </span>
                  </div>
                  <Slider.Track>
                    <Slider.Fill />
                    <Slider.Thumb />
                  </Slider.Track>
                </Slider>
                <p className="text-xs text-[var(--bh-muted)]">{t("rain.wind_hint")}</p>
              </div>

              <div className="flex items-center justify-between gap-4 border-t border-[var(--bh-line)] pt-4">
                <div>
                  <p className="text-sm font-medium text-[var(--bh-ink)]">{t("rain.ripples")}</p>
                  <p className="text-xs text-[var(--bh-muted)]">{t("rain.ripples_hint")}</p>
                </div>
                <Switch
                  aria-label={t("rain.ripples")}
                  isSelected={rain.ripples}
                  isDisabled={isPending || !rain.enabled}
                  onChange={(checked) => setRain({ ripples: checked })}
                >
                  <Switch.Content>
                    <Switch.Control>
                      <Switch.Thumb />
                    </Switch.Control>
                  </Switch.Content>
                </Switch>
              </div>
            </div>
          </Card.Content>
        </Card>

        <p className="text-xs leading-relaxed text-[var(--bh-muted)]">{t("future_hint")}</p>
      </div>
    </div>
  );
}
