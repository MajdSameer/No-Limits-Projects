"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { cx } from "@nlr/ui";

import type { BoardRowDTO, BoardsDTO, InspectorRowDTO } from "./Board";
import { AnnouncementCelebration } from "./AnnouncementCelebration";
import { BookingCelebration } from "./BookingCelebration";
import { armAudio, audioRunning } from "../lib/celebrate";
import { cellMessage, cellTier } from "../lib/leaderboard-messages";
import { useLiveRefresh } from "../lib/live";
import { sydneyToday } from "../lib/sydney";
import { tierProgress } from "../lib/tiers";

/**
 * Full-screen DARK wall leaderboard for /live — black background, each rep's box
 * outlined in a "fluorescent" glow in their gender colour (pink ♀ / blue ♂),
 * and every MovePro number they've submitted today listed inside the box. Shows
 * Today / This month (with incentive-tier gaps) / Next 3 months, polls live, and
 * runs the per-booking celebration.
 */

const EMOJI: Record<string, string> = { hit: "🎉", over: "🔥", wild: "🐐" };

/** Staff ids kept off the /live sales cards (Today / This month / Next 3 months).
 * Dany is a Site Inspector on /live, not a rep — see the inspectors strip. */
const HIDDEN_SALES_IDS = new Set(["dany"]);

/** Site inspectors kept off /live (box and celebrations), even though the sheet still has their card. */
const HIDDEN_INSPECTOR_IDS = new Set(["danny"]);

/** Daily targets set for the wall, overriding the "/ 8" on the sheet cards (David and Clara raised by 2). */
const TARGET_OVERRIDES: Record<string, number> = { david: 10, clara: 10 };

/** Pilot / co-pilot programme: an experienced rep (pilot) paired with a newer one
 * (co-pilot). On the Today grid each pair shares ONE joined purple box instead of
 * two separate cards. Ids are the staff slugs. If either half is missing from the
 * board (inactive / not on today), the other just shows as a normal card. */
// Programme paused (2026-12): no pairs, so every rep has their own card and no partner names show.
// To bring it back, list pairs here, e.g. { pilotId: "jenifer", copilotId: "maritta" }.
/** Reps tagged "PILOT" next to their name on the This month list (staff ids). */
const PILOT_IDS = new Set(["nisreen", "jenifer", "randee", "hadeel", "jessica", "ann", "emilia"]);

const PILOT_PAIRS: { pilotId: string; copilotId: string }[] = [];

/** Fluorescent glow outline for a box, by gender. */
function glow(g: "f" | "m" | "x"): string {
  if (g === "f") return "border border-pink-400 shadow-[0_0_13px_0_rgba(244,114,182,0.6)]";
  if (g === "m") return "border border-sky-400 shadow-[0_0_13px_0_rgba(56,189,248,0.6)]";
  return "border border-slate-400/80 shadow-[0_0_10px_0_rgba(203,213,225,0.4)]";
}

/** Glowing rank dot, by gender. */
function glowDot(g: "f" | "m" | "x"): string {
  if (g === "f") return "bg-pink-400 shadow-[0_0_8px_1px_rgba(244,114,182,0.95)]";
  if (g === "m") return "bg-sky-400 shadow-[0_0_8px_1px_rgba(56,189,248,0.95)]";
  return "bg-slate-300 shadow-[0_0_6px_1px_rgba(255,255,255,0.55)]";
}

function monthlyMessage(pct: number): string {
  if (pct >= 100) return "GOAL SMASHED — what a month 🎉🎉";
  if (pct >= 90) return "Final stretch — bring it home 🏁";
  if (pct >= 75) return "So close to target — keep firing 🔥";
  if (pct >= 50) return "Over halfway there — push on 💪";
  if (pct >= 25) return "Building nicely — keep the leads coming 🚚";
  return "Fresh month, big target — let's chase it 🚀";
}

/** Today's box — name + today's count against goal. The neon glow tints by
 * gender; a hot tier swaps it for the gold "goal hit" outline. */
function GlowCell({ r }: { r: BoardRowDTO }) {
  const tier = cellTier(r.count, r.goal);
  const hot = tier === "hit" || tier === "over" || tier === "wild";
  return (
    <li
      title={cellMessage(r.staffId, sydneyToday(), tier)}
      className={cx(
        "flex min-h-0 flex-col justify-center overflow-hidden rounded-xl bg-white/[0.05] p-3",
        hot ? "border-2 border-accent-400 shadow-[0_0_18px_0_rgba(255,212,46,0.65)]" : glow(r.gender),
      )}
    >
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-bold text-white [font-size:clamp(1.05rem,1.2vw,1.4rem)]">
          {r.name}
          {EMOJI[tier] && <span className="ml-1">{EMOJI[tier]}</span>}
        </span>
        <span className="shrink-0 leading-none font-black text-white tabular-nums">
          <span className="[font-size:clamp(2rem,2.5vw,2.7rem)]">{r.count}</span>
          <span className="font-semibold text-white/35 [font-size:clamp(1.05rem,1.2vw,1.4rem)]">/{r.goal ?? "—"}</span>
        </span>
      </div>
    </li>
  );
}

/** One half of a pilot/co-pilot box: role label, name, and today's count vs target. */
function PairHalf({ r, role }: { r: BoardRowDTO; role: "Pilot" | "Co-pilot" }) {
  const tier = cellTier(r.count, r.goal);
  return (
    <div
      title={cellMessage(r.staffId, sydneyToday(), tier)}
      className="flex min-w-0 flex-1 flex-col justify-center px-3 py-2"
    >
      <span className="text-[0.75rem] font-bold tracking-[0.16em] text-purple-300 uppercase">{role}</span>
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate font-bold text-white [font-size:clamp(1.05rem,1.2vw,1.4rem)]">
          {r.name}
          {EMOJI[tier] && <span className="ml-1">{EMOJI[tier]}</span>}
        </span>
        <span className="shrink-0 leading-none font-black text-white tabular-nums">
          <span className="[font-size:clamp(2rem,2.5vw,2.7rem)]">{r.count}</span>
          <span className="font-semibold text-white/35 [font-size:clamp(1.05rem,1.2vw,1.4rem)]">/{r.goal ?? "—"}</span>
        </span>
      </div>
    </div>
  );
}

/** A pilot + co-pilot joined into one double-width box with a purple glow: both
 * names and each one's target for the day, side by side. */
function PairCell({ pilot, copilot }: { pilot: BoardRowDTO; copilot: BoardRowDTO }) {
  return (
    <li className="col-span-2 flex min-h-0 items-stretch overflow-hidden rounded-xl border border-purple-400 bg-purple-500/[0.09] shadow-[0_0_16px_1px_rgba(168,85,247,0.7)]">
      <PairHalf r={pilot} role="Pilot" />
      <span aria-hidden className="my-3 w-px shrink-0 bg-purple-400/40" />
      <PairHalf r={copilot} role="Co-pilot" />
    </li>
  );
}

/** A site inspector's box — neon-green glow, name, and their today / month
 * inspection counts. (Per-inspection job#·rep chips are intentionally not shown;
 * the celebration still pops the job number + sales rep when one lands.) */
function InspectorCell({ r }: { r: InspectorRowDTO }) {
  return (
    <li className="flex min-h-0 flex-col justify-center overflow-hidden rounded-xl border border-green-400 bg-green-500/[0.07] p-3 shadow-[0_0_15px_1px_rgba(74,222,128,0.65)]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-2xl font-bold text-white">{r.name}</span>
          <span className="text-[0.6rem] font-bold tracking-[0.15em] text-green-300 uppercase">
            Inspector
          </span>
        </span>
        {/* Today (white) + this month (green) */}
        <span className="flex shrink-0 items-end gap-3 leading-none">
          <span className="text-right">
            <span className="block text-4xl font-bold text-white tabular-nums">
              {r.count}
              {r.target != null && <span className="text-2xl font-semibold text-white/35">/{r.target}</span>}
            </span>
            <span className="text-[0.55rem] font-semibold tracking-[0.12em] text-white/40 uppercase">
              today
            </span>
          </span>
          <span className="text-right">
            <span className="block text-4xl font-black text-green-300 tabular-nums">{r.month}</span>
            <span className="text-[0.55rem] font-semibold tracking-[0.12em] text-green-300/55 uppercase">
              month
            </span>
          </span>
        </span>
      </div>
    </li>
  );
}

/** The extra-services booker's box — neon-purple glow, name, today's count vs target and the
 * month total (same layout as an inspector box). */
function ExtraServicesCell({ r }: { r: BoardsDTO["extraServices"] }) {
  return (
    <li className="flex min-h-0 flex-col justify-center overflow-hidden rounded-xl border border-purple-400 bg-purple-500/[0.09] p-3 shadow-[0_0_15px_1px_rgba(168,85,247,0.7)]">
      <div className="flex items-center justify-between gap-2">
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-2xl font-bold text-white">{r.name}</span>
          <span className="text-[0.6rem] font-bold tracking-[0.15em] text-purple-300 uppercase">Extra services</span>
        </span>
        <span className="flex shrink-0 items-end gap-3 leading-none">
          <span className="text-right">
            <span className="block text-4xl font-bold text-white tabular-nums">
              {r.count}
              {r.target != null && <span className="text-2xl font-semibold text-white/35">/{r.target}</span>}
            </span>
            <span className="text-[0.55rem] font-semibold tracking-[0.12em] text-white/40 uppercase">today</span>
          </span>
          <span className="text-right">
            <span className="block text-4xl font-black text-purple-300 tabular-nums">{r.month}</span>
            <span className="text-[0.55rem] font-semibold tracking-[0.12em] text-purple-300/55 uppercase">month</span>
          </span>
        </span>
      </div>
    </li>
  );
}

/** Chip showing how many bookings a rep is off their next incentive tier. */
function TierChip({ count }: { count: number }) {
  const t = tierProgress(count);
  if (t.top) {
    return (
      <span className="shrink-0 rounded bg-accent-400/25 px-2 py-0.5 text-sm font-bold text-accent-300">
        ★ Super Bonus
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded bg-white/10 px-2 py-0.5 text-sm font-semibold whitespace-nowrap text-white/70 tabular-nums">
      <span className="font-bold text-accent-300">{t.gap}</span> off {t.next!.name}
    </span>
  );
}

/** Compact dollars for the wall: exact under $10k ($8,450), abbreviated above ($42.3k). */
function moneyCompact(n: number): string {
  const v = Math.round(n);
  if (Math.abs(v) >= 10000) {
    const k = v / 1000;
    return `$${k % 1 === 0 ? k.toFixed(0) : k.toFixed(1)}k`;
  }
  return `$${v.toLocaleString()}`;
}

/**
 * "Booked for others" — how many times each rep has booked a job FOR ANOTHER
 * sales rep through the public /booked form: a bold month count plus a small
 * "+n today". Counts come from the form's pick-list (exact names), self-bookings
 * excluded server-side.
 */
function BookedForOthers({ rows }: { rows: { name: string; today: number; month: number }[] }) {
  const total = rows.reduce((s, r) => s + r.month, 0);
  return (
    <section className="flex min-h-0 flex-col">
      <div className="flex shrink-0 items-baseline justify-between gap-2">
        <h2 className="truncate text-lg font-bold text-white">Booked for others</h2>
        <span className="text-lg font-bold text-fuchsia-300">{total}</span>
      </div>
      <ol className="mt-2 flex min-h-0 flex-1 flex-col divide-y divide-white/10 overflow-hidden rounded-2xl border border-fuchsia-400/30 bg-fuchsia-500/[0.05] shadow-[0_0_14px_0_rgba(232,121,249,0.25)]">
        {rows.length === 0 ? (
          <li className="px-3 py-4 text-center text-sm font-medium text-white/45">
            Nothing yet this month — reps log jobs they book for each other on <span className="text-fuchsia-300">/booked</span>
          </li>
        ) : (
          rows.map((r, i) => (
            <li key={r.name} className="flex h-10 shrink-0 items-center gap-2 px-3">
              <span
                className={cx(
                  "w-5 shrink-0 text-center text-sm font-bold",
                  i === 0 ? "text-accent-400" : i < 3 ? "text-brand-200" : "text-white/40",
                )}
              >
                {i + 1}
              </span>
              <span className="min-w-0 flex-1 truncate text-base font-semibold text-white">{r.name}</span>
              {r.today > 0 && (
                <span className="shrink-0 rounded bg-fuchsia-400/20 px-1.5 py-0.5 text-xs font-bold whitespace-nowrap text-fuchsia-200 tabular-nums">
                  +{r.today}
                </span>
              )}
              <span className="w-7 shrink-0 text-right text-lg font-bold text-white tabular-nums">{r.month}</span>
            </li>
          ))
        )}
      </ol>
    </section>
  );
}

/** A dense ranked row (Next 3 months). */
function RankRow({ r, i, tier }: { r: BoardRowDTO; i: number; tier?: boolean }) {
  return (
    <li className="flex min-h-0 flex-1 items-center gap-2 overflow-hidden px-3">
      <span
        className={cx(
          "w-5 text-center text-sm font-bold",
          i === 0 ? "text-accent-400" : i < 3 ? "text-brand-200" : "text-white/40",
        )}
      >
        {i + 1}
      </span>
      <span aria-hidden className={cx("size-2.5 shrink-0 rounded-full", glowDot(r.gender))} />
      <span className="flex-1 truncate text-base font-semibold text-white">{r.name}</span>
      {tier && <TierChip count={r.count} />}
      <span className="w-9 text-right text-lg font-bold text-white tabular-nums">{r.count}</span>
    </li>
  );
}

/**
 * A "This month" row — one clean line: rank · dot · name · tier chip, then two
 * fixed-width right-aligned number columns (monthly count, then NET revenue in
 * emerald). Fixed widths keep the numbers in tidy columns down the list.
 */
function MonthRow({ r, i, partner, pilot }: { r: BoardRowDTO; i: number; partner?: string; pilot?: boolean }) {
  const hasRev = typeof r.revenue === "number";
  return (
    <li className="flex min-h-0 flex-1 items-center gap-2 overflow-hidden px-3">
      <span
        className={cx(
          "w-5 shrink-0 text-center text-sm font-bold",
          i === 0 ? "text-accent-400" : i < 3 ? "text-brand-200" : "text-white/40",
        )}
      >
        {i + 1}
      </span>
      <span aria-hidden className={cx("size-2.5 shrink-0 rounded-full", glowDot(r.gender))} />
      <span className="min-w-0 flex-1 truncate text-base font-semibold text-white">
        {r.name}
        {/* Pilot / co-pilot partner, after a dot. Last in the line so a narrow
            column truncates the partner first and the rep's own name stays. */}
        {partner && <span className="font-medium text-purple-300"> • {partner}</span>}
        {pilot && (
          <span className="ml-2 rounded bg-purple-500/20 px-1.5 py-0.5 align-middle text-[0.6rem] font-bold tracking-[0.14em] text-purple-300 uppercase">
            Pilot
          </span>
        )}
      </span>
      <TierChip count={r.count} />
      <span className="w-7 shrink-0 text-right text-lg font-bold text-white tabular-nums">{r.count}</span>
      <span className="w-[4.25rem] shrink-0 text-right text-base font-black text-emerald-300 tabular-nums">
        {hasRev ? moneyCompact(r.revenue!) : ""}
      </span>
    </li>
  );
}

export function LiveBoard({ initial }: { initial: BoardsDTO }) {
  const [data, setData] = useState<BoardsDTO>(initial);
  const [soundLocked, setSoundLocked] = useState(true);
  const inFlight = useRef(false);

  // Browsers block audio until the page is interacted with. On a wall TV nobody
  // clicks, so keep arming on ANY interaction (not just once) and surface a
  // "tap to enable sound" prompt until the context is actually running — else
  // the gong/applause silently never play.
  useEffect(() => {
    const sync = () => setSoundLocked(!audioRunning());
    const arm = () => {
      armAudio();
      window.setTimeout(sync, 80); // resume() is async — re-check just after
    };
    sync();
    window.addEventListener("pointerdown", arm);
    window.addEventListener("keydown", arm);
    document.addEventListener("visibilitychange", sync);
    // A wall TV never gets a second click — if the browser auto-suspends an
    // idle context for power saving, nothing above would ever fire again.
    // Keep re-arming (and re-checking the banner) on a timer too.
    const keepAliveId = window.setInterval(arm, 15000);
    return () => {
      window.removeEventListener("pointerdown", arm);
      window.removeEventListener("keydown", arm);
      document.removeEventListener("visibilitychange", sync);
      window.clearInterval(keepAliveId);
    };
  }, []);

  const refetch = useCallback(() => {
    if (inFlight.current) return; // don't stack — the board query takes a few seconds
    inFlight.current = true;
    fetch("/api/boards", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      // Ignore the empty fallback the API returns on a cold-DB hiccup —
      // keep showing the last good board instead of blanking the screen.
      .then((d: BoardsDTO | null) => {
        if (d && Array.isArray(d.daily) && d.daily.length > 0) setData(d);
      })
      .catch(() => undefined)
      .finally(() => {
        inFlight.current = false;
      });
  }, []);
  useLiveRefresh(["bookings", "clock"], refetch);

  // Sales cards only — Dany is shown as a Site Inspector instead (strip below),
  // not as a rep. Filtered here, for /live only, so Game Day / /tv keep the data.
  const salesOnly = (r: BoardRowDTO) => !HIDDEN_SALES_IDS.has(r.staffId);
  const inspectors = data.inspectors
    .filter((r) => !HIDDEN_INSPECTOR_IDS.has(r.id))
    .map((r) => ({ ...r, target: TARGET_OVERRIDES[r.id] ?? r.target }));
  const extraServices = data.extraServices && {
    ...data.extraServices,
    target: TARGET_OVERRIDES[data.extraServices.id] ?? data.extraServices.target,
  };
  const daily = data.daily.filter(salesOnly);
  const dailyTotal = daily.reduce((s, r) => s + r.count, 0);
  // Joined pilot/co-pilot boxes first (strongest pair on top), then everyone else.
  const dailyById = new Map(daily.map((r) => [r.staffId, r]));
  const pairs = PILOT_PAIRS.flatMap((p) => {
    const pilot = dailyById.get(p.pilotId);
    const copilot = dailyById.get(p.copilotId);
    return pilot && copilot ? [{ pilot, copilot }] : [];
  }).sort((a, b) => b.pilot.count + b.copilot.count - (a.pilot.count + a.copilot.count));
  const pairedIds = new Set(pairs.flatMap((p) => [p.pilot.staffId, p.copilot.staffId]));
  const singles = daily.filter((r) => !pairedIds.has(r.staffId));
  // Each paired rep's partner, so the This month list can show "Jenifer • Maritta".
  const partnerOf = new Map<string, string>();
  for (const p of pairs) {
    partnerOf.set(p.pilot.staffId, p.copilot.name);
    partnerOf.set(p.copilot.staffId, p.pilot.name);
  }
  const monthly = data.monthly.filter(salesOnly).sort((a, b) => b.count - a.count);
  const pipeline = data.pipeline.filter(salesOnly).sort((a, b) => b.count - a.count);
  const pipelineTotal = pipeline.reduce((s, r) => s + r.count, 0);
  const pct = data.monthlyGoal > 0 ? Math.round((data.monthlyTotal / data.monthlyGoal) * 100) : 0;
  const dailyTarget = data.dailyTarget ?? 0;
  const dailyPct = dailyTarget > 0 ? Math.round((dailyTotal / dailyTarget) * 100) : 0;
  const dailyHit = dailyTarget > 0 && dailyTotal >= dailyTarget;

  return (
    <main className="relative flex h-dvh flex-col gap-3 overflow-hidden bg-black p-4 text-white sm:p-5">
      <BookingCelebration daily={daily} inspectors={inspectors} extra={extraServices} />
      {/* The instant "X booked #JOB for Y" moment from the public /booked form. */}
      <AnnouncementCelebration />

      {soundLocked && (
        <button
          type="button"
          onClick={() => armAudio()}
          className="fixed right-4 bottom-4 z-50 flex animate-pulse items-center gap-2 rounded-full border border-accent-400/50 bg-black/85 px-4 py-2 text-sm font-semibold text-accent-200 shadow-lg backdrop-blur"
        >
          <span aria-hidden>🔇</span> Tap anywhere to enable sound
        </button>
      )}

      {data.daily.length === 0 && (
        <div className="absolute inset-0 z-20 grid place-items-center bg-black/95">
          <p className="animate-pulse text-xl font-semibold text-white/60">Loading the board…</p>
        </div>
      )}

      {/* Top band: prominent TODAY number (left) + team monthly goal (right) */}
      <div className="flex shrink-0 items-stretch gap-3">
        {/* TODAY — the hero number, biggest thing on the wall */}
        <section
          className={cx(
            "relative flex shrink-0 items-center gap-5 overflow-hidden rounded-2xl px-6 py-3 shadow-lg",
            dailyHit
              ? "border-2 border-accent-400 bg-accent-400/10 shadow-[0_0_28px_-4px_rgba(255,212,46,0.7)]"
              : "border border-accent-400/40 bg-white/[0.04]",
          )}
        >
          <div
            aria-hidden
            className="absolute inset-0 -z-0 [background:radial-gradient(75%_120%_at_0%_0%,rgba(255,212,46,0.16),transparent_65%)]"
          />
          <div className="relative">
            <p className="text-[0.65rem] font-semibold tracking-[0.2em] text-accent-300/80 uppercase">
              Today
            </p>
            <p className="flex items-baseline gap-2 leading-none">
              <span className="font-display text-7xl font-black tracking-tight text-white tabular-nums">
                {dailyTotal}
              </span>
              <span className="text-3xl font-bold text-white/40 tabular-nums">
                / {dailyTarget || "—"}
              </span>
            </p>
            <p className="mt-1 text-xs font-semibold text-white/55">
              bookings · <span className="text-accent-300">{data.activeToday ?? 0}</span> on shift
            </p>
          </div>
          {dailyTarget > 0 && (
            <div className="relative flex h-full flex-col justify-center">
              <span className="text-4xl font-bold text-accent-400 tabular-nums">
                {dailyHit ? "✓" : `${dailyPct}%`}
              </span>
            </div>
          )}
        </section>

        {/* Team monthly goal band */}
        <section className="relative flex-1 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3 shadow-lg">
          <div
            aria-hidden
            className="absolute inset-0 -z-0 opacity-60 [background:radial-gradient(80%_140%_at_100%_0%,rgba(255,212,46,0.12),transparent_60%)]"
          />
          <div className="relative flex h-full items-center gap-5">
            <div className="shrink-0">
              <p className="text-[0.65rem] font-semibold tracking-wider text-white/50 uppercase">
                This month · team goal
              </p>
              <p className="flex items-baseline gap-1.5">
                <span className="text-4xl font-bold tracking-tight tabular-nums">
                  {data.monthlyTotal.toLocaleString()}
                </span>
                <span className="text-lg font-semibold text-white/50">
                  / {data.monthlyGoal.toLocaleString()}
                </span>
              </p>
            </div>
            <div className="min-w-0 flex-1">
              <div aria-hidden className="h-2.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-accent-400 to-accent-300 shadow-[0_0_12px_rgba(255,212,46,0.7)] transition-all duration-1000"
                  style={{ width: `${Math.min(100, pct)}%` }}
                />
              </div>
              <p className="mt-1.5 truncate text-sm font-semibold text-accent-300">{monthlyMessage(pct)}</p>
            </div>
            <div className="shrink-0 text-right">
              <span className="text-5xl font-bold tracking-tight text-accent-400 tabular-nums">{pct}%</span>
              <p className="text-[0.65rem] font-medium text-white/50">
                {Math.max(0, data.monthlyGoal - data.monthlyTotal).toLocaleString()} to go
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Three zones fill the rest of the screen */}
      <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[minmax(0,6fr)_minmax(0,3.2fr)_minmax(0,1.6fr)_minmax(0,1.6fr)]">
        {/* TODAY — glowing boxes with each rep's MovePro numbers */}
        <section className="flex min-h-0 flex-col">
          <div className="flex shrink-0 items-baseline justify-between">
            <h2 className="text-lg font-bold text-white">Today</h2>
            <span className="text-sm font-medium text-white/50">
              {dailyTarget > 0 ? `team target ${dailyTarget}` : `${dailyTotal} bookings`}
            </span>
          </div>
          {/* p-1 + no overflow-hidden so the fluorescent glow isn't clipped */}
          <ul className="mt-2 grid min-h-0 flex-1 grid-cols-3 gap-3 p-1 sm:grid-cols-4 [grid-auto-rows:1fr]">
            {pairs.map((p) => (
              <PairCell key={p.pilot.staffId} pilot={p.pilot} copilot={p.copilot} />
            ))}
            {singles.map((r) => (
              <GlowCell key={r.staffId} r={r} />
            ))}
          </ul>

          {/* Strip below the reps: Site Inspectors (green) beside Extra Services (purple). */}
          <div className="mt-3 grid shrink-0 grid-cols-2 gap-4">
            {inspectors.length > 0 ? (
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-3 px-1">
                  <span className="text-sm font-bold tracking-[0.2em] text-green-300 uppercase">
                    {inspectors.length === 1 ? "Site Inspector" : "Site Inspectors"}
                  </span>
                  <span aria-hidden className="h-px flex-1 bg-green-400/30" />
                  <span className="text-sm font-medium text-white/50">today</span>
                </div>
                <ul className={cx("mt-2 grid gap-3 p-1 [grid-auto-rows:1fr]", inspectors.length > 1 ? "grid-cols-2" : "grid-cols-1")}>
                  {inspectors.map((r) => (
                    <InspectorCell key={r.id} r={r} />
                  ))}
                </ul>
              </div>
            ) : (
              <div />
            )}
            {extraServices && (
              <div className="flex min-w-0 flex-col">
                <div className="flex items-center gap-3 px-1">
                  <span className="text-sm font-bold tracking-[0.2em] text-purple-300 uppercase">
                    Extra Services
                  </span>
                  <span aria-hidden className="h-px flex-1 bg-purple-400/30" />
                  <span className="text-sm font-medium text-white/50">today</span>
                </div>
                <ul className="mt-2 grid grid-cols-1 gap-3 p-1 [grid-auto-rows:1fr]">
                  <ExtraServicesCell r={extraServices} />
                </ul>
              </div>
            )}
          </div>
        </section>

        {/* THIS MONTH — incentive-tier gaps + each rep's NET revenue */}
        <section className="flex min-h-0 flex-col">
          <div className="flex shrink-0 items-baseline justify-between">
            <h2 className="text-lg font-bold text-white">This month</h2>
            <span className="text-lg font-bold text-white">{data.monthlyTotal}</span>
          </div>
          <ol className="mt-2 flex min-h-0 flex-1 flex-col divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
            {monthly.map((r, i) => (
              <MonthRow key={r.staffId} r={r} i={i} partner={partnerOf.get(r.staffId)} pilot={PILOT_IDS.has(r.staffId)} />
            ))}
          </ol>
        </section>

        {/* NEXT 3 MONTHS */}
        <section className="flex min-h-0 flex-col">
          <div className="flex shrink-0 items-baseline justify-between">
            <h2 className="text-lg font-bold text-white">Next 3 months</h2>
            <span className="text-lg font-bold text-white">{pipelineTotal}</span>
          </div>
          <ol className="mt-2 flex min-h-0 flex-1 flex-col divide-y divide-white/10 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04]">
            {pipeline.map((r, i) => (
              <RankRow key={r.staffId} r={r} i={i} />
            ))}
          </ol>
        </section>

        {/* BOOKED FOR OTHERS — the /booked form tally (right-hand column) */}
        <BookedForOthers rows={data.bookedForOthers ?? []} />
      </div>
    </main>
  );
}
