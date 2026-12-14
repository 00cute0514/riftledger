import React, { useMemo, useState } from 'react';
import {
  Activity,
  ChevronRight,
  Crosshair,
  Filter,
  Flame,
  ShieldAlert,
  TrendingUp,
  Users,
} from 'lucide-react';
import type {
  OverviewData,
  ProvenanceDrawerPayload,
  TeamScoutingProfile,
} from '../types/grid';
import { formatClock } from '../lib/draftEngine';
import { ChampionAvatar, RolePill } from './ChampionBadge';
import { FearlessCurveChart, GoldTimelineChart } from './Charts';
import { TacticalRiftMap } from './TacticalRiftMap';

interface MacroScoutingModuleProps {
  overview: OverviewData;
  profile: TeamScoutingProfile;
  selfScoutMode: boolean;
  activePatch: string;
  activeSide: 'all' | 'blue' | 'red';
  onChangePatch: (patch: string) => void;
  onChangeSide: (side: 'all' | 'blue' | 'red') => void;
  onOpenProvenance: (payload: ProvenanceDrawerPayload) => void;
}

export const MacroScoutingModule: React.FC<MacroScoutingModuleProps> = ({
  overview,
  profile,
  selfScoutMode,
  activePatch,
  activeSide,
  onChangePatch,
  onChangeSide,
  onOpenProvenance,
}) => {
  const [selectedPlayerId, setSelectedPlayerId] = useState<string>('ALL');
  const [compareSideGold, setCompareSideGold] = useState(false);

  const slice = useMemo(() => {
    if (activePatch !== 'ALL' && profile.by_patch[activePatch]) {
      return profile.by_patch[activePatch];
    }
    return profile.summary[activeSide];
  }, [profile, activePatch, activeSide]);

  const focusedPlayer = useMemo(
    () => profile.players.find((p) => p.player_id === selectedPlayerId) ?? null,
    [profile.players, selectedPlayerId],
  );

  const gd14 = slice.gold_timeline.find((p) => p.min === 14)?.gd ?? 0;

  return (
    <div className="space-y-4">
      {/* Top Team Banner + Filter Bar */}
      <div className="rounded-xl border border-[#1D293B] bg-[#101722] px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div
            className={`w-10 h-10 rounded-lg border flex items-center justify-center font-mono-num font-bold text-sm shrink-0 ${
              selfScoutMode
                ? 'border-sky-400/60 bg-sky-500/15 text-sky-300'
                : 'border-rose-400/50 bg-rose-500/12 text-rose-300'
            }`}
          >
            {profile.name
              .split(/\s+/)
              .map((w) => w[0])
              .join('')
              .slice(0, 3)
              .toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 data-testid="scouting-team-heading" className="text-base font-bold text-white truncate">
                {profile.name}
              </h2>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono-num font-semibold border border-[#24364E] bg-[#0B111B] text-slate-300">
                {profile.region}
              </span>
              {selfScoutMode && (
                <span
                  data-testid="self-scout-indicator"
                  className="px-2 py-0.5 rounded text-[10px] font-mono-num font-bold bg-sky-500/20 text-sky-300 border border-sky-400/50"
                >
                  CLOUD9 INTERNAL SELF-SCOUT
                </span>
              )}
            </div>
            <div className="text-xs font-mono-num text-slate-400 mt-0.5">
              {slice.wins}W–{slice.games - slice.wins}L ({(slice.winrate * 100).toFixed(1)}% WR · n={slice.games} verified games · {profile.series_count} series)
            </div>
          </div>
        </div>

        {/* Filters: Side + Patch + Player */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 text-[11px] font-mono-num text-slate-400">
            <Filter className="w-3.5 h-3.5" />
          </div>
          <div className="inline-flex rounded-lg border border-[#223248] bg-[#0B1018] p-0.5 text-xs font-mono-num">
            {(['all', 'blue', 'red'] as const).map((side) => (
              <button
                key={side}
                type="button"
                disabled={activePatch !== 'ALL'}
                onClick={() => onChangeSide(side)}
                className={`px-2.5 py-1 rounded uppercase transition ${
                  activeSide === side && activePatch === 'ALL'
                    ? side === 'blue'
                      ? 'bg-[#00AEEF] text-[#04101A] font-bold'
                      : side === 'red'
                        ? 'bg-[#E5484D] text-white font-bold'
                        : 'bg-slate-200 text-slate-900 font-bold'
                    : 'text-slate-400 hover:text-white disabled:opacity-40'
                }`}
              >
                {side}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter by patch"
            value={activePatch}
            onChange={(e) => onChangePatch(e.target.value)}
            className="rounded-lg border border-[#223248] bg-[#0B1018] px-2.5 py-1.5 text-xs font-mono-num text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">All Patches ({profile.summary.all.games}g)</option>
            {profile.patches.map((p) => (
              <option key={p} value={p}>
                Patch {p} ({profile.by_patch[p]?.games ?? 0}g)
              </option>
            ))}
          </select>

          <select
            aria-label="Focus player"
            value={selectedPlayerId}
            onChange={(e) => setSelectedPlayerId(e.target.value)}
            className="rounded-lg border border-[#223248] bg-[#0B1018] px-2.5 py-1.5 text-xs font-mono-num text-slate-200 focus:outline-none focus:border-sky-500"
          >
            <option value="ALL">All 5 Starters</option>
            {profile.players.slice(0, 6).map((p) => (
              <option key={p.player_id} value={p.player_id}>
                [{p.primary_role}] {p.name} ({p.games}g)
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          {
            label: 'Win Rate',
            value: `${(slice.winrate * 100).toFixed(1)}%`,
            sub: `${slice.wins}/${slice.games} games`,
            accent: slice.winrate >= 0.55 ? 'text-emerald-300' : slice.winrate < 0.45 ? 'text-rose-300' : 'text-white',
          },
          {
            label: 'Blue / Red Split',
            value: `${(profile.summary.blue.winrate * 100).toFixed(0)}% / ${(profile.summary.red.winrate * 100).toFixed(0)}%`,
            sub: `B:${profile.summary.blue.games}g · R:${profile.summary.red.games}g`,
            accent: 'text-sky-300',
          },
          {
            label: 'Avg GD @ 14m',
            value: `${gd14 >= 0 ? '+' : ''}${Math.round(gd14)}g`,
            sub: `Avg dur ${formatClock(slice.avg_duration_sec)}`,
            accent: gd14 >= 0 ? 'text-emerald-300' : 'text-rose-300',
          },
          {
            label: '1st Voidgrub',
            value: `${(slice.first_voidgrub_rate * 100).toFixed(1)}%`,
            sub: `Avg ${slice.avg_voidgrubs} grubs / g`,
            accent: 'text-amber-300',
          },
          {
            label: '1st Dragon',
            value: `${(slice.first_dragon_rate * 100).toFixed(1)}%`,
            sub: `Avg @ ${formatClock(slice.avg_first_dragon_sec)}`,
            accent: 'text-emerald-300',
          },
          {
            label: 'First Blood / Tower',
            value: `${(slice.first_blood_rate * 100).toFixed(0)}% / ${(slice.first_tower_rate * 100).toFixed(0)}%`,
            sub: `K/D ${slice.avg_kills}/${slice.avg_deaths}`,
            accent: 'text-slate-100',
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="rounded-xl border border-[#1D293B] bg-[#101722] px-3.5 py-3"
          >
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
              {kpi.label}
            </div>
            <div className={`text-lg font-mono-num font-bold mt-1 ${kpi.accent}`}>
              {kpi.value}
            </div>
            <div className="text-[11px] font-mono-num text-slate-400 mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {/* Main Tactical Row: Schematic Rift Map + Gold & Fearless Curves */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        <div className="lg:col-span-7">
          <TacticalRiftMap
            teamName={profile.name}
            slice={slice}
            activeSide={activePatch === 'ALL' ? activeSide : 'all'}
            onInspectKill={(kill) =>
              onOpenProvenance({
                title: `${kill.first_blood ? 'First Blood' : 'Early Kill'} at ${formatClock(kill.sec)}`,
                subtitle: `${profile.name} (${kill.side.toUpperCase()}) vs ${kill.opponent} at GRID coords (${Math.round(kill.x)}, ${Math.round(kill.y)})`,
                sampleLabel: `Series ${kill.series_id} · Game ${kill.game_number}`,
                matches: [
                  {
                    series_id: kill.series_id,
                    game_number: kill.game_number,
                    event: 'Verified GRID Early Kill Telemetry',
                    patch: activePatch === 'ALL' ? profile.patches[0] || '—' : activePatch,
                    opponent: kill.opponent,
                    side: kill.side,
                    won: kill.won,
                    gd14: null,
                  },
                ],
              })
            }
          />
        </div>

        <div className="lg:col-span-5 space-y-4">
          {/* Gold-Diff Timeline */}
          <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-4">
            <div className="flex items-center justify-between gap-2 mb-2">
              <div>
                <div className="text-[10px] font-mono-num uppercase tracking-wider text-sky-400">
                  Economic Trajectory
                </div>
                <h3 className="text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5">
                  <Activity className="w-4 h-4 text-sky-400" />
                  Gold Differential Timeline (@5m–@25m)
                </h3>
              </div>
              {activePatch === 'ALL' && (
                <button
                  type="button"
                  onClick={() => setCompareSideGold((v) => !v)}
                  className={`px-2 py-1 rounded border text-[11px] font-mono-num transition ${
                    compareSideGold
                      ? 'border-sky-400/60 bg-sky-500/15 text-sky-300'
                      : 'border-slate-700 bg-[#0B1018] text-slate-400 hover:text-white'
                  }`}
                >
                  {compareSideGold ? 'Blue vs Red ON' : 'Compare Sides'}
                </button>
              )}
            </div>
            <GoldTimelineChart
              timeline={slice.gold_timeline}
              blueTimeline={profile.summary.blue.gold_timeline}
              redTimeline={profile.summary.red.gold_timeline}
              compareSides={compareSideGold && activePatch === 'ALL'}
            />
          </div>

          {/* Fearless Series Depth Curve */}
          <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-4">
            <div className="mb-2">
              <div className="text-[10px] font-mono-num uppercase tracking-wider text-amber-400">
                Bo5 Fearless Resilience
              </div>
              <h3 className="text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-amber-400" />
                Game 1 → Game 5 Winrate &amp; Pool Depth
              </h3>
            </div>
            <FearlessCurveChart
              globalSeries={overview.fearless_global}
              teamSeries={profile.fearless_by_game}
              teamName={profile.name}
            />
          </div>
        </div>
      </div>

      {/* Draft-to-Macro Linkage Section */}
      <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-emerald-400">
              Draft-to-Macro Causal Linkage
            </div>
            <h3 className="text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              How Signature Picks Shift {profile.name}&apos;s 14m Gold &amp; Objective Priority
            </h3>
          </div>
          <span className="text-[11px] font-mono-num text-slate-400">
            Baseline GD@14: {Math.round(profile.draft_to_macro[0]?.baseline_gd14 ?? 0)}g · Click any card for match IDs
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {profile.draft_to_macro.slice(0, 8).map((entry) => (
            <button
              key={entry.champion}
              type="button"
              onClick={() =>
                onOpenProvenance({
                  title: `Draft-to-Macro: ${profile.name} on ${entry.champion}`,
                  subtitle: `GD@14 shifts ${entry.gd14_delta >= 0 ? '+' : ''}${Math.round(entry.gd14_delta)}g vs team baseline; Voidgrub 1st shifts ${(entry.voidgrub_delta * 100).toFixed(1)}pp`,
                  sampleLabel: `n=${entry.games}/${entry.total_team_games} games (${entry.wins}W)`,
                  matches: entry.provenance,
                })
              }
              className="text-left rounded-lg border border-[#1E2C40] bg-[#0B111B] hover:border-sky-500/60 p-3 transition flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <ChampionAvatar name={entry.champion} role={entry.role} size="sm" />
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">{entry.champion}</div>
                    <div className="text-[10px] font-mono-num text-slate-400">
                      {entry.role} · {entry.wins}/{entry.games}W ({(entry.winrate * 100).toFixed(0)}%)
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                  {entry.games}/{entry.total_team_games}g
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-mono-num">
                <div className="rounded bg-[#111A28] px-2 py-1.5">
                  <div className="text-[9px] text-slate-400">GD@14 Δ</div>
                  <div
                    className={`font-bold ${
                      entry.gd14_delta >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {entry.gd14_delta >= 0 ? '+' : ''}
                    {Math.round(entry.gd14_delta)}g
                  </div>
                </div>
                <div className="rounded bg-[#111A28] px-2 py-1.5">
                  <div className="text-[9px] text-slate-400">GRUB Δ</div>
                  <div
                    className={`font-bold ${
                      entry.voidgrub_delta >= 0 ? 'text-amber-300' : 'text-slate-400'
                    }`}
                  >
                    {entry.voidgrub_delta >= 0 ? '+' : ''}
                    {(entry.voidgrub_delta * 100).toFixed(0)}pp
                  </div>
                </div>
                <div className="rounded bg-[#111A28] px-2 py-1.5">
                  <div className="text-[9px] text-slate-400">DRK Δ</div>
                  <div
                    className={`font-bold ${
                      entry.dragon_delta >= 0 ? 'text-sky-300' : 'text-slate-400'
                    }`}
                  >
                    {entry.dragon_delta >= 0 ? '+' : ''}
                    {(entry.dragon_delta * 100).toFixed(0)}pp
                  </div>
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Bottom Row: Roster Comfort + Target Bans + How-to-Win Counter Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Roster & Champion Pools */}
        <div className="lg:col-span-7 rounded-xl border border-[#1D293B] bg-[#101722] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5">
              <Users className="w-4 h-4 text-sky-400" />
              {focusedPlayer
                ? `Player Deep-Dive: ${focusedPlayer.name} (${focusedPlayer.primary_role})`
                : `Active Roster & Champion Pools (${profile.name})`}
            </h3>
            {focusedPlayer && (
              <button
                type="button"
                onClick={() => setSelectedPlayerId('ALL')}
                className="text-xs font-mono-num text-sky-400 hover:underline"
              >
                Show Full Roster
              </button>
            )}
          </div>

          <div className="space-y-2">
            {(focusedPlayer ? [focusedPlayer] : profile.players.slice(0, 5)).map((pl) => (
              <div
                key={pl.player_id}
                className="rounded-lg border border-[#1E2C40] bg-[#0B111B] p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <RolePill role={pl.primary_role} />
                    <span className="text-sm font-bold text-white">{pl.name}</span>
                    <span className="text-[11px] font-mono-num text-slate-400">
                      {pl.wins}W–{pl.games - pl.wins}L ({(pl.winrate * 100).toFixed(0)}%)
                    </span>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] font-mono-num text-slate-300">
                    <span>KDA <strong className="text-white">{pl.kda.toFixed(2)}</strong></span>
                    <span>DPM <strong className="text-white">{Math.round(pl.avg_dpm)}</strong></span>
                    <span>KP <strong className="text-white">{pl.avg_kp.toFixed(0)}%</strong></span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {pl.champions.slice(0, focusedPlayer ? 8 : 5).map((c) => (
                    <span
                      key={c.champion}
                      className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#111B2B] border border-[#22334B] text-[11px] font-mono-num"
                    >
                      <span className="text-slate-100 font-medium">{c.champion}</span>
                      <span className={c.winrate >= 0.55 ? 'text-emerald-300' : 'text-slate-400'}>
                        {c.wins}/{c.games}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Respect Ban Radar */}
          <div className="pt-2 border-t border-[#1D293B]">
            <div className="text-[11px] font-mono-num uppercase tracking-wider text-rose-400 mb-2 inline-flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5" />
              Most Banned Against {profile.name}
            </div>
            <div className="flex flex-wrap gap-2">
              {profile.target_bans_against.slice(0, 6).map((b) => (
                <div
                  key={b.champion}
                  className="rounded-lg border border-rose-500/25 bg-rose-500/5 px-2.5 py-1.5 text-xs font-mono-num flex items-center gap-2"
                >
                  <span className="font-semibold text-white">{b.champion}</span>
                  <span className="text-rose-300">{(b.rate * 100).toFixed(0)}% ({b.bans} bans)</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* How-to-Win Strategic Action Plan */}
        <div className="lg:col-span-5 rounded-xl border border-[#1D293B] bg-[#101722] p-4 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5">
              <Crosshair className="w-4 h-4 text-emerald-400" />
              {selfScoutMode ? 'Cloud9 Self-Audit Vulnerability Radar' : `How to Beat ${profile.name}`}
            </h3>
            <span className="text-[10px] font-mono-num text-slate-400">Verified GRID</span>
          </div>

          {profile.how_to_win.map((insight) => (
            <button
              key={insight.id}
              type="button"
              onClick={() =>
                onOpenProvenance({
                  title: insight.headline,
                  subtitle: insight.detail,
                  sampleLabel: `n=${insight.sample_n}/${insight.sample_total} games`,
                  matches: insight.provenance,
                })
              }
              className="w-full text-left rounded-lg border border-[#1E2C40] bg-[#0B111B] hover:border-sky-500/60 p-3 transition space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold ${
                    insight.priority === 'HIGH'
                      ? 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                      : 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                  }`}
                >
                  {insight.priority}
                </span>
                <span className="text-[10px] font-mono-num text-emerald-300">
                  n={insight.sample_n}/{insight.sample_total} games
                </span>
              </div>
              <div className="text-xs font-semibold text-white leading-snug">
                {insight.headline}
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">{insight.detail}</p>
              <div className="text-[10px] font-mono-num text-sky-400 inline-flex items-center gap-1">
                Inspect {insight.provenance.length} GRID match feeds <ChevronRight className="w-3 h-3" />
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Verified Recent Match Ledger */}
      <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-4">
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-semibold text-slate-100">
            Verified Recent GRID Match Ledger ({profile.name})
          </h3>
          <span className="text-[11px] font-mono-num text-slate-400">
            Showing latest {profile.recent_matches.length} valid finished games
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#1D293B] text-[10px] font-mono-num uppercase text-slate-400">
                <th className="py-2 pr-3">Series#G</th>
                <th className="py-2 pr-3">Date</th>
                <th className="py-2 pr-3">Event / Patch</th>
                <th className="py-2 pr-3">Opponent</th>
                <th className="py-2 pr-3">Side</th>
                <th className="py-2 pr-3">Result</th>
                <th className="py-2 pr-3 text-right">GD@14</th>
                <th className="py-2 pr-3 text-right">Grub / Drk</th>
                <th className="py-2">5-Champion Draft</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#162030]">
              {profile.recent_matches.slice(0, 10).map((m) => (
                <tr key={`${m.series_id}-${m.game_number}`} className="hover:bg-[#131D2D]/60">
                  <td className="py-2 pr-3 font-mono-num text-sky-300 whitespace-nowrap">
                    #{m.series_id} G{m.game_number}
                  </td>
                  <td className="py-2 pr-3 font-mono-num text-slate-400 whitespace-nowrap">
                    {m.date}
                  </td>
                  <td className="py-2 pr-3 text-slate-300 whitespace-nowrap">
                    {m.event} <span className="font-mono-num text-slate-500">· p{m.patch}</span>
                  </td>
                  <td className="py-2 pr-3 font-medium text-white whitespace-nowrap">
                    {m.opponent_name}
                  </td>
                  <td className="py-2 pr-3 font-mono-num uppercase">
                    <span className={m.side === 'blue' ? 'text-sky-400' : 'text-rose-400'}>
                      {m.side}
                    </span>
                  </td>
                  <td className="py-2 pr-3 font-mono-num">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                        m.won
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {m.won ? 'WIN' : 'LOSS'}
                    </span>
                  </td>
                  <td
                    className={`py-2 pr-3 font-mono-num text-right whitespace-nowrap ${
                      m.gd14 != null && m.gd14 >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }`}
                  >
                    {m.gd14 != null ? `${m.gd14 >= 0 ? '+' : ''}${m.gd14}g` : '—'}
                  </td>
                  <td className="py-2 pr-3 font-mono-num text-right text-slate-300 whitespace-nowrap">
                    {m.voidgrubs} / {m.dragons}
                  </td>
                  <td className="py-2 text-slate-300 whitespace-nowrap">
                    {m.picks.join(' · ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
