export type SnowfallConfig = {
  /** Master switch to enable or disable the background snowfall & bottom drift effect. */
  enabled: boolean;
  /** Relative snowfall density multiplier (0.25 = light flurries, 1 = default, 1.6 = brisk). */
  intensity: number;
  /** Maximum snowdrift crest height at the bottom edge of the viewport, in CSS pixels. */
  maxAccumulation: number;
};

export type RainConfig = {
  /** Master switch to enable or disable the background rain effect. */
  enabled: boolean;
  /** Relative raindrop density multiplier (0.25 = drizzle, 1 = steady, 1.6 = heavy). */
  intensity: number;
  /** Wind slant in degrees (-24..24; negative slants top-right -> bottom-left, 0 = vertical). */
  wind: number;
  /** Show elliptical water ripples and fine splash beads along the bottom edge. */
  ripples: boolean;
};

export type AtmosphereConfig = {
  snowfall: SnowfallConfig;
  rain: RainConfig;
};

export const SNOWFALL_LIMITS = {
  intensityMin: 0.25,
  intensityMax: 1.6,
  intensityStep: 0.05,
  accumulationMin: 16,
  accumulationMax: 64,
  accumulationStep: 2,
} as const;

export const RAIN_LIMITS = {
  intensityMin: 0.25,
  intensityMax: 1.6,
  intensityStep: 0.05,
  windMin: -24,
  windMax: 24,
  windStep: 2,
} as const;

/**
 * Site-wide seasonal / weather atmosphere presets.
 * Persisted settings in `ga_site_settings` override these defaults at runtime.
 */
export const DEFAULT_ATMOSPHERE: AtmosphereConfig = {
  snowfall: {
    enabled: true,
    intensity: 1,
    maxAccumulation: 40,
  },
  rain: {
    enabled: false,
    intensity: 1,
    wind: -8,
    ripples: true,
  },
};

function parseBooleanFlag(raw: string | undefined): boolean | undefined {
  if (!raw) return undefined;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true" || normalized === "1" || normalized === "on") return true;
  if (normalized === "false" || normalized === "0" || normalized === "off") return false;
  return undefined;
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

export function sanitizeAtmosphere(raw: unknown): AtmosphereConfig {
  const root = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const snowRaw =
    root.snowfall && typeof root.snowfall === "object"
      ? (root.snowfall as Record<string, unknown>)
      : {};
  const rainRaw =
    root.rain && typeof root.rain === "object" ? (root.rain as Record<string, unknown>) : {};

  const snowEnabled =
    typeof snowRaw.enabled === "boolean" ? snowRaw.enabled : DEFAULT_ATMOSPHERE.snowfall.enabled;
  const snowIntensity =
    Math.round(
      clampNumber(
        snowRaw.intensity,
        SNOWFALL_LIMITS.intensityMin,
        SNOWFALL_LIMITS.intensityMax,
        DEFAULT_ATMOSPHERE.snowfall.intensity,
      ) * 100,
    ) / 100;
  const maxAccumulation = Math.round(
    clampNumber(
      snowRaw.maxAccumulation,
      SNOWFALL_LIMITS.accumulationMin,
      SNOWFALL_LIMITS.accumulationMax,
      DEFAULT_ATMOSPHERE.snowfall.maxAccumulation,
    ),
  );

  const rainEnabled =
    typeof rainRaw.enabled === "boolean" ? rainRaw.enabled : DEFAULT_ATMOSPHERE.rain.enabled;
  const rainIntensity =
    Math.round(
      clampNumber(
        rainRaw.intensity,
        RAIN_LIMITS.intensityMin,
        RAIN_LIMITS.intensityMax,
        DEFAULT_ATMOSPHERE.rain.intensity,
      ) * 100,
    ) / 100;
  const wind = Math.round(
    clampNumber(
      rainRaw.wind,
      RAIN_LIMITS.windMin,
      RAIN_LIMITS.windMax,
      DEFAULT_ATMOSPHERE.rain.wind,
    ),
  );
  const ripples =
    typeof rainRaw.ripples === "boolean" ? rainRaw.ripples : DEFAULT_ATMOSPHERE.rain.ripples;

  return {
    snowfall: {
      enabled: snowEnabled,
      intensity: snowIntensity,
      maxAccumulation,
    },
    rain: {
      enabled: rainEnabled,
      intensity: rainIntensity,
      wind,
      ripples,
    },
  };
}

/**
 * Resolves fallback atmosphere configuration when no database row is present.
 */
export function getAtmosphereConfig(): AtmosphereConfig {
  const envSnow = parseBooleanFlag(process.env.NEXT_PUBLIC_SNOWFALL);
  const envRain = parseBooleanFlag(process.env.NEXT_PUBLIC_RAIN);
  return {
    snowfall: {
      ...DEFAULT_ATMOSPHERE.snowfall,
      enabled: envSnow ?? DEFAULT_ATMOSPHERE.snowfall.enabled,
    },
    rain: {
      ...DEFAULT_ATMOSPHERE.rain,
      enabled: envRain ?? DEFAULT_ATMOSPHERE.rain.enabled,
    },
  };
}
