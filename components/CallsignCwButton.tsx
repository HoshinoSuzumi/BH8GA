"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import TablerBuildingBroadcastTower from "@/components/Icons/TablerBuildingBroadcastTower";
import { Tooltip } from "@/components/Tooltip";

type MorseUnit = "." | "-";
type MorseChar = {
  char: string;
  units: readonly MorseUnit[];
};

const CALLSIGN_MORSE: readonly MorseChar[] = [
  { char: "B", units: ["-", ".", ".", "."] },
  { char: "H", units: [".", ".", ".", "."] },
  { char: "8", units: ["-", "-", "-", ".", "."] },
  { char: "G", units: ["-", "-", "."] },
  { char: "A", units: [".", "-"] },
];

const CW_FREQ_HZ = 700;
const DIT_MS = 67; // 18 WPM
const DAH_MS = DIT_MS * 3;
const INTRA_GAP_MS = DIT_MS;
const CHAR_GAP_MS = DIT_MS * 3;
const START_OFFSET_MS = 120;
const END_HOLD_MS = 220;

type CwEvent = {
  charIdx: number;
  unitIdx: number;
  startMs: number;
  durationMs: number;
};

function buildCwSchedule(): { events: CwEvent[]; totalMs: number } {
  const events: CwEvent[] = [];
  let cursor = 0;

  CALLSIGN_MORSE.forEach((item, charIdx) => {
    item.units.forEach((unit, unitIdx) => {
      const durationMs = unit === "-" ? DAH_MS : DIT_MS;
      events.push({ charIdx, unitIdx, startMs: cursor, durationMs });
      cursor += durationMs;
      if (unitIdx < item.units.length - 1) {
        cursor += INTRA_GAP_MS;
      }
    });
    if (charIdx < CALLSIGN_MORSE.length - 1) {
      cursor += CHAR_GAP_MS;
    }
  });

  return { events, totalMs: cursor + END_HOLD_MS };
}

const CW_SCHEDULE = buildCwSchedule();

export function CallsignCwButton({ showIcon = false }: { showIcon?: boolean }) {
  const t = useTranslations("home");
  const [isKeying, setIsKeying] = useState(false);
  const [activeSymbol, setActiveSymbol] = useState<{ charIdx: number; unitIdx: number } | null>(
    null,
  );

  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeNodesRef = useRef<Array<{ osc: OscillatorNode; gain: GainNode }>>([]);
  const timersRef = useRef<number[]>([]);

  const stopKeying = () => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];

    const ctx = audioCtxRef.current;
    const now = ctx ? ctx.currentTime : 0;
    for (const { osc, gain } of activeNodesRef.current) {
      try {
        if (ctx) {
          gain.gain.cancelScheduledValues(now);
          gain.gain.setValueAtTime(Math.max(gain.gain.value, 0.0001), now);
          gain.gain.linearRampToValueAtTime(0.0001, now + 0.01);
          osc.stop(now + 0.015);
        } else {
          osc.stop();
        }
      } catch {
        // Ignore nodes that have already completed playback.
      }
    }
    activeNodesRef.current = [];
    setIsKeying(false);
    setActiveSymbol(null);
  };

  useEffect(() => {
    return () => {
      for (const id of timersRef.current) {
        window.clearTimeout(id);
      }
      timersRef.current = [];
      for (const { osc, gain } of activeNodesRef.current) {
        try {
          osc.stop();
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore already stopped audio nodes.
        }
      }
      activeNodesRef.current = [];
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        void audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const startKeying = () => {
    stopKeying();

    try {
      const AudioCtor =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtor) {
        let ctx = audioCtxRef.current;
        if (!ctx || ctx.state === "closed") {
          ctx = new AudioCtor();
          audioCtxRef.current = ctx;
        }
        if (ctx.state === "suspended") {
          void ctx.resume();
        }

        const baseTime = ctx.currentTime + START_OFFSET_MS / 1000;
        const envelopeSec = 0.006;
        const peakGain = 0.12;

        for (const ev of CW_SCHEDULE.events) {
          const startSec = baseTime + ev.startMs / 1000;
          const durSec = ev.durationMs / 1000;
          const endSec = startSec + durSec;

          const osc = ctx.createOscillator();
          const gain = ctx.createGain();

          osc.type = "sine";
          osc.frequency.setValueAtTime(CW_FREQ_HZ, startSec);

          gain.gain.setValueAtTime(0.0001, startSec);
          gain.gain.linearRampToValueAtTime(peakGain, startSec + envelopeSec);
          gain.gain.setValueAtTime(
            peakGain,
            Math.max(startSec + envelopeSec, endSec - envelopeSec),
          );
          gain.gain.linearRampToValueAtTime(0.0001, endSec);

          osc.connect(gain);
          gain.connect(ctx.destination);

          osc.start(startSec);
          osc.stop(endSec + 0.01);

          activeNodesRef.current.push({ osc, gain });
        }
      }
    } catch {
      // Visual-only fallback if Web Audio API is unavailable or blocked.
    }

    setIsKeying(true);

    for (const ev of CW_SCHEDULE.events) {
      timersRef.current.push(
        window.setTimeout(() => {
          setActiveSymbol({ charIdx: ev.charIdx, unitIdx: ev.unitIdx });
        }, START_OFFSET_MS + ev.startMs),
      );
      timersRef.current.push(
        window.setTimeout(
          () => {
            setActiveSymbol((prev) =>
              prev && prev.charIdx === ev.charIdx && prev.unitIdx === ev.unitIdx ? null : prev,
            );
          },
          START_OFFSET_MS + ev.startMs + ev.durationMs,
        ),
      );
    }

    timersRef.current.push(
      window.setTimeout(() => {
        activeNodesRef.current = [];
        timersRef.current = [];
        setIsKeying(false);
        setActiveSymbol(null);
      }, START_OFFSET_MS + CW_SCHEDULE.totalMs),
    );
  };

  return (
    <Tooltip content={t("cw_hint")}>
      <button
        type="button"
        onClick={() => (isKeying ? stopKeying() : startKeying())}
        aria-pressed={isKeying}
        className="group inline-flex cursor-pointer items-center rounded-xs text-[var(--bh-item)] transition-colors duration-150 hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-item-hover)]"
      >
        {showIcon && (
          <TablerBuildingBroadcastTower
            aria-hidden="true"
            className={`mr-1.5 size-[14px] shrink-0 transition-opacity duration-100 ${
              isKeying
                ? activeSymbol
                  ? "text-[var(--bh-item-hover)] opacity-100"
                  : "text-[var(--bh-item-hover)] opacity-55"
                : "opacity-75 group-hover:opacity-100"
            }`}
          />
        )}
        <span
          className={`underline decoration-dotted underline-offset-4 transition-colors duration-150 ${
            isKeying
              ? "text-[var(--bh-item-hover)] decoration-[var(--bh-item-hover)]"
              : "decoration-[var(--bh-line-strong)] group-hover:decoration-[var(--bh-item-hover)]"
          }`}
        >
          BH8GA
        </span>
        <span
          aria-hidden="true"
          className={`inline-grid transition-[grid-template-columns,opacity,margin] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            isKeying ? "ml-2 grid-cols-[1fr] opacity-100" : "ml-0 grid-cols-[0fr] opacity-0"
          }`}
        >
          <span className="min-w-0 overflow-hidden">
            <span className="inline-flex items-center gap-2 whitespace-nowrap py-1">
              {CALLSIGN_MORSE.map((item, charIdx) => (
                <span key={item.char} className="inline-flex items-center gap-[3px]">
                  {item.units.map((unit, unitIdx) => {
                    const active =
                      activeSymbol?.charIdx === charIdx && activeSymbol?.unitIdx === unitIdx;
                    return (
                      <span
                        key={unitIdx}
                        className={`inline-block rounded-full bg-current transition-[color,opacity,transform] duration-75 ${
                          unit === "-" ? "h-[2px] w-[7px]" : "size-[2.5px]"
                        } ${
                          active
                            ? "scale-110 text-[var(--bh-item-hover)] opacity-100"
                            : "text-[var(--bh-muted)] opacity-35"
                        }`}
                      />
                    );
                  })}
                </span>
              ))}
            </span>
          </span>
        </span>
      </button>
    </Tooltip>
  );
}

/** Splits localized radio bio text around literal "BH8GA" to embed the interactive CW trigger naturally. */
export function RadioBioText({ text }: { text: string }) {
  const token = "BH8GA";
  const idx = text.indexOf(token);
  if (idx === -1) return <>{text}</>;

  return (
    <>
      {text.slice(0, idx)}
      <CallsignCwButton />
      {text.slice(idx + token.length)}
    </>
  );
}
