import React, { useMemo, useState } from 'react';
import {
  Lock,
  RotateCcw,
  Sparkles,
  ShieldAlert,
  TrendingUp,
  Layers,
  CheckCircle2,
  Search,
  ChevronRight,
} from 'lucide-react';
import type {
  Bo5Preset,
  DraftModelData,
  GameDraftState,
  OverviewData,
  ProvenanceDrawerPayload,
  Role,
  Side,
  TeamScoutingProfile,
} from '../types/grid';
import {
  collectPriorFearlessLocks,
  evaluateDraft,
  recommendNextPicks,
  recommendPriorityBans,
} from '../lib/draftEngine';
import { ChampionAvatar, RoleGlyph, RolePill } from './ChampionBadge';

const ROLES_LIST: (Role | 'ALL')[] = ['ALL', 'TOP', 'JGL', 'MID', 'BOT', 'SUP'];

interface SlotTarget {
  side: Side;
  kind: 'ban' | 'pick';
  index: number;
}

interface FearlessDraftModuleProps {
  overview: OverviewData;
  draftModel: DraftModelData;
  blueTeamId: string;
  redTeamId: string;
  blueProfile: TeamScoutingProfile | null;
  redProfile: TeamScoutingProfile | null;
  seriesGames: GameDraftState[];
  activeGameIndex: number;
  onChangeGameIndex: (idx: number) => void;
  onUpdateSeriesGames: (games: GameDraftState[]) => void;
  onLoadPreset: (preset: Bo5Preset) => void;
  onSwapSides: () => void;
  onOpenProvenance: (payload: ProvenanceDrawerPayload) => void;
}

export const FearlessDraftModule: React.FC<FearlessDraftModuleProps> = ({
  overview,
  draftModel,
  blueTeamId,
  redTeamId,
  blueProfile,
  redProfile,
  seriesGames,
  activeGameIndex,
  onChangeGameIndex,
  onUpdateSeriesGames,
  onLoadPreset,
  onSwapSides,
  onOpenProvenance,
}) => {
  const [selectedSlot, setSelectedSlot] = useState<SlotTarget>({
    side: 'blue',
    kind: 'pick',
    index: 0,
  });
  const [roleFilter, setRoleFilter] = useState<Role | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const currentGame = seriesGames[activeGameIndex];
  const { all: priorLocks, byGame: priorLocksByGame } = useMemo(
    () => collectPriorFearlessLocks(seriesGames, activeGameIndex),
    [seriesGames, activeGameIndex],
  );

  const usedInCurrentGame = useMemo(() => {
    const s = new Set<string>();
    [
      ...currentGame.blueBans,
      ...currentGame.redBans,
      ...currentGame.bluePicks,
      ...currentGame.redPicks,
    ].forEach((c) => {
      if (c) s.add(c);
    });
    return s;
  }, [currentGame]);

  const evaluation = useMemo(
    () =>
      evaluateDraft(
        currentGame.bluePicks,
        currentGame.redPicks,
        blueTeamId,
        redTeamId,
        priorLocks,
        draftModel,
      ),
    [currentGame.bluePicks, currentGame.redPicks, blueTeamId, redTeamId, priorLocks, draftModel],
  );

  const activeSideToRecommend: Side = selectedSlot.side;

  const recommendedPicks = useMemo(
    () =>
      recommendNextPicks(
        activeSideToRecommend,
        currentGame.bluePicks,
        currentGame.redPicks,
        [...currentGame.blueBans, ...currentGame.redBans],
        priorLocks,
        blueTeamId,
        redTeamId,
        draftModel,
        roleFilter,
        5,
      ),
    [
      activeSideToRecommend,
      currentGame.bluePicks,
      currentGame.redPicks,
      currentGame.blueBans,
      currentGame.redBans,
      priorLocks,
      blueTeamId,
      redTeamId,
      draftModel,
      roleFilter,
    ],
  );

  const priorityBans = useMemo(() => {
    const unavailable = new Set([...usedInCurrentGame, ...priorLocks]);
    const targetOpp = activeSideToRecommend === 'blue' ? redTeamId : blueTeamId;
    return recommendPriorityBans(targetOpp, unavailable, draftModel, 4);
  }, [activeSideToRecommend, redTeamId, blueTeamId, usedInCurrentGame, priorLocks, draftModel]);

  const sortedChampions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.values(draftModel.champions)
      .filter((c) => {
        if (roleFilter !== 'ALL' && c.primary_role !== roleFilter) return false;
        if (q && !c.name.toLowerCase().includes(q)) return false;
        return true;
      })
      .sort((a, b) => b.presence_rate - a.presence_rate || b.games - a.games);
  }, [draftModel.champions, roleFilter, searchQuery]);

  const blueTeamName = blueProfile?.name || draftModel.teams[blueTeamId]?.name || 'Blue Side';
  const redTeamName = redProfile?.name || draftModel.teams[redTeamId]?.name || 'Red Side';

  const assignChampionToSlot = (champName: string, overrideSlot?: SlotTarget) => {
    const target = overrideSlot ?? selectedSlot;
    if (priorLocks.has(champName) || usedInCurrentGame.has(champName)) return;

    const updated = seriesGames.map((g, idx) => {
      if (idx !== activeGameIndex) return g;
      const copy: GameDraftState = {
        ...g,
        blueBans: [...g.blueBans],
        redBans: [...g.redBans],
        bluePicks: [...g.bluePicks],
        redPicks: [...g.redPicks],
      };
      if (target.kind === 'ban') {
        if (target.side === 'blue') copy.blueBans[target.index] = champName;
        else copy.redBans[target.index] = champName;
      } else {
        if (target.side === 'blue') copy.bluePicks[target.index] = champName;
        else copy.redPicks[target.index] = champName;
      }
      return copy;
    });
    onUpdateSeriesGames(updated);

    // Advance cursor automatically to the next empty slot of the same kind
    const nextGame = updated[activeGameIndex];
    const searchOrder: SlotTarget[] =
      target.kind === 'ban'
        ? [
            ...Array.from({ length: 5 }, (_, i) => ({ side: 'blue' as Side, kind: 'ban' as const, index: i })),
            ...Array.from({ length: 5 }, (_, i) => ({ side: 'red' as Side, kind: 'ban' as const, index: i })),
          ]
        : [
            ...Array.from({ length: 5 }, (_, i) => ({ side: 'blue' as Side, kind: 'pick' as const, index: i })),
            ...Array.from({ length: 5 }, (_, i) => ({ side: 'red' as Side, kind: 'pick' as const, index: i })),
          ];

    const getVal = (s: SlotTarget) => {
      if (s.kind === 'ban') return s.side === 'blue' ? nextGame.blueBans[s.index] : nextGame.redBans[s.index];
      return s.side === 'blue' ? nextGame.bluePicks[s.index] : nextGame.redPicks[s.index];
    };
    const nextEmpty = searchOrder.find((s) => !getVal(s));
    if (nextEmpty) {
      setSelectedSlot(nextEmpty);
    }
  };

  const clearSlot = (target: SlotTarget) => {
    const updated = seriesGames.map((g, idx) => {
      if (idx !== activeGameIndex) return g;
      const copy: GameDraftState = {
        ...g,
        blueBans: [...g.blueBans],
        redBans: [...g.redBans],
        bluePicks: [...g.bluePicks],
        redPicks: [...g.redPicks],
      };
      if (target.kind === 'ban') {
        if (target.side === 'blue') copy.blueBans[target.index] = null;
        else copy.redBans[target.index] = null;
      } else {
        if (target.side === 'blue') copy.bluePicks[target.index] = null;
        else copy.redPicks[target.index] = null;
      }
      return copy;
    });
    onUpdateSeriesGames(updated);
    setSelectedSlot(target);
  };

  const resetCurrentGame = () => {
    const updated = seriesGames.map((g, idx) =>
      idx === activeGameIndex
        ? {
            gameNumber: g.gameNumber,
            blueBans: [null, null, null, null, null],
            redBans: [null, null, null, null, null],
            bluePicks: [null, null, null, null, null],
            redPicks: [null, null, null, null, null],
          }
        : g,
    );
    onUpdateSeriesGames(updated);
    setSelectedSlot({ side: 'blue', kind: 'pick', index: 0 });
  };

  const bluePct = Math.round(evaluation.blueWinProb * 1000) / 10;
  const redPct = Math.round(evaluation.redWinProb * 1000) / 10;

  // Dynamic counter insights for the opponent team
  const opponentProfile = redTeamId !== '47351' ? redProfile : blueProfile;
  const counterInsights = opponentProfile?.how_to_win ?? [];

  const componentsList = [
    { label: 'Side Baseline', value: evaluation.componentsPp.sideBaseline },
    { label: 'Champ Meta', value: evaluation.componentsPp.championMeta },
    { label: 'Team Comfort', value: evaluation.componentsPp.teamComfort },
    { label: 'Pair Synergy', value: evaluation.componentsPp.pairSynergy },
    { label: 'H2H Counters', value: evaluation.componentsPp.matchupCounters },
    { label: 'Fearless Pool', value: evaluation.componentsPp.fearlessPressure },
  ];

  return (
    <div className="space-y-4">
      {/* Top Series Bar: Bo5 Fearless Game Switcher + Real GRID Preset Loader */}
      <div className="rounded-xl border border-[#1D293B] bg-[#101722] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 text-xs font-mono-num uppercase tracking-wider text-sky-400 mr-1">
            <Layers className="w-4 h-4" />
            Bo5 Hard Fearless
          </div>
          <div className="inline-flex rounded-lg border border-[#1F2E43] bg-[#0B1018] p-0.5">
            {seriesGames.map((g, idx) => {
              const pickCount =
                g.bluePicks.filter(Boolean).length + g.redPicks.filter(Boolean).length;
              const active = idx === activeGameIndex;
              return (
                <button
                  key={g.gameNumber}
                  type="button"
                  data-testid={`fearless-game-tab-${g.gameNumber}`}
                  onClick={() => onChangeGameIndex(idx)}
                  className={`px-3 py-1.5 rounded-md text-xs font-mono-num font-semibold transition flex items-center gap-1.5 ${
                    active
                      ? 'bg-[#00AEEF] text-[#05101A]'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <span>G{g.gameNumber}</span>
                  {pickCount > 0 && (
                    <span
                      className={`text-[10px] px-1 rounded ${
                        active ? 'bg-black/20 text-[#05101A]' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {pickCount}/10
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <span
            data-testid="fearless-lock-badge"
            className="inline-flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-xs font-mono-num text-amber-300"
          >
            <Lock className="w-3.5 h-3.5" />
            {priorLocks.size} Fearless Locked
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="text-[11px] font-mono-num text-slate-400" htmlFor="bo5-preset-select">
            Load Official GRID Bo5:
          </label>
          <select
            id="bo5-preset-select"
            data-testid="bo5-preset-select"
            defaultValue=""
            onChange={(e) => {
              const found = overview.bo5_presets.find((p) => p.series_id === e.target.value);
              if (found) onLoadPreset(found);
            }}
            className="rounded-lg border border-[#24344B] bg-[#0B111B] px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:border-sky-500 max-w-[290px]"
          >
            <option value="" disabled>
              Select real Cloud9 Kia Bo5 series...
            </option>
            {overview.bo5_presets.map((preset) => (
              <option key={preset.series_id} value={preset.series_id}>
                #{preset.series_id} · {preset.label} ({preset.games_count}G · p{preset.patch})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={onSwapSides}
            className="px-2.5 py-1.5 rounded-lg border border-[#24344B] bg-[#0C131F] text-xs font-medium text-slate-200 hover:border-sky-500/60 hover:text-sky-300 transition"
          >
            Swap Sides
          </button>

          <button
            type="button"
            onClick={resetCurrentGame}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#24344B] bg-[#0C131F] text-xs font-medium text-slate-300 hover:border-rose-500/60 hover:text-rose-300 transition"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset G{currentGame.gameNumber}
          </button>
        </div>
      </div>

      {/* Live Draft Winrate Impact Meter */}
      <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#00AEEF]" />
            <span className="text-sm font-bold text-sky-300">{blueTeamName}</span>
            <span className="text-[11px] font-mono-num uppercase text-slate-400">BLUE SIDE</span>
            <span
              data-testid="live-blue-winrate"
              className="text-xl font-mono-num font-bold text-white ml-1"
            >
              {bluePct.toFixed(1)}%
            </span>
          </div>

          <div className="text-[11px] font-mono-num uppercase tracking-wider text-slate-400">
            Live Draft Winrate Impact · Empirical Bayes Log-Odds (N={draftModel.total_games.toLocaleString()} GRID Games)
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="live-red-winrate"
              className="text-xl font-mono-num font-bold text-white mr-1"
            >
              {redPct.toFixed(1)}%
            </span>
            <span className="text-[11px] font-mono-num uppercase text-slate-400">RED SIDE</span>
            <span className="text-sm font-bold text-rose-300">{redTeamName}</span>
            <span className="w-2.5 h-2.5 rounded-full bg-[#E5484D]" />
          </div>
        </div>

        {/* Dual Progress Meter */}
        <div className="relative h-3.5 rounded-full bg-[#1C2738] overflow-hidden flex border border-[#26354B]">
          <div
            className="h-full bg-gradient-to-r from-[#0284C7] to-[#00AEEF] transition-all duration-300"
            style={{ width: `${bluePct}%` }}
          />
          <div
            className="h-full bg-gradient-to-r from-[#E5484D] to-[#BE123C] flex-1 transition-all duration-300"
          />
          <div className="absolute inset-y-0 left-1/2 w-0.5 bg-white/70" />
        </div>

        {/* 6-Factor Transparent Decomposition */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mt-3">
          {componentsList.map((comp) => {
            const positive = comp.value > 0.05;
            const negative = comp.value < -0.05;
            return (
              <div
                key={comp.label}
                className="rounded-lg border border-[#1B2738] bg-[#0B111B] px-2.5 py-1.5 flex items-center justify-between"
              >
                <span className="text-[11px] text-slate-400 truncate">{comp.label}</span>
                <span
                  className={`text-xs font-mono-num font-semibold ${
                    positive
                      ? 'text-sky-300'
                      : negative
                        ? 'text-rose-300'
                        : 'text-slate-400'
                  }`}
                >
                  {comp.value > 0 ? '+' : ''}
                  {comp.value.toFixed(1)}pp
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main 3-Column Draft War Room */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,300px)_1fr_minmax(0,300px)] gap-4 items-start">
        {/* BLUE SIDE BOARD */}
        <div className="rounded-xl border border-sky-500/30 bg-[#101722] p-3.5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1D293B] pb-2">
            <div>
              <div className="text-[10px] font-mono-num uppercase tracking-wider text-sky-400">
                Blue Side · First Pick
              </div>
              <div className="text-sm font-bold text-white">{blueTeamName}</div>
            </div>
            <span className="text-xs font-mono-num text-sky-300 font-semibold">
              {bluePct.toFixed(1)}%
            </span>
          </div>

          {/* Blue Bans */}
          <div>
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-slate-400 mb-1.5">
              Blue Bans (5)
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {currentGame.blueBans.map((champ, idx) => {
                const isSelected =
                  selectedSlot.side === 'blue' &&
                  selectedSlot.kind === 'ban' &&
                  selectedSlot.index === idx;
                const role = champ ? draftModel.champions[champ]?.primary_role : undefined;
                return (
                  <button
                    key={`bb-${idx}`}
                    type="button"
                    data-testid={`blue-ban-${idx}`}
                    onClick={() =>
                      champ
                        ? clearSlot({ side: 'blue', kind: 'ban', index: idx })
                        : setSelectedSlot({ side: 'blue', kind: 'ban', index: idx })
                    }
                    className={`rounded-lg border p-1.5 text-center transition flex flex-col items-center justify-center min-h-[54px] ${
                      isSelected
                        ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/50'
                        : champ
                          ? 'border-slate-700 bg-[#0B1018] hover:border-rose-400/60'
                          : 'border-dashed border-slate-700/80 bg-[#0B1018]/60 hover:border-sky-500/50'
                    }`}
                    title={champ ? `${champ} (click to remove ban)` : `Select Blue Ban ${idx + 1}`}
                  >
                    {champ ? (
                      <>
                        <ChampionAvatar name={champ} role={role} size="xs" locked />
                        <span className="text-[9px] text-slate-300 truncate w-full mt-1 line-through decoration-rose-400/70">
                          {champ}
                        </span>
                      </>
                    ) : (
                      <span className="text-[10px] font-mono-num text-slate-500">B{idx + 1}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Blue Picks */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
              Blue Picks (5)
            </div>
            {currentGame.bluePicks.map((champ, idx) => {
              const isSelected =
                selectedSlot.side === 'blue' &&
                selectedSlot.kind === 'pick' &&
                selectedSlot.index === idx;
              const stat = champ ? draftModel.champions[champ] : undefined;
              const teamStat = champ ? draftModel.teams[blueTeamId]?.champion_pool_map[champ] : undefined;
              return (
                <div
                  key={`bp-${idx}`}
                  data-testid={`blue-pick-${idx}`}
                  onClick={() => setSelectedSlot({ side: 'blue', kind: 'pick', index: idx })}
                  className={`rounded-lg border px-2.5 py-2 cursor-pointer transition flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'border-sky-400 bg-sky-500/15 ring-1 ring-sky-400/40'
                      : 'border-[#1E2C40] bg-[#0B111B] hover:border-sky-500/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[10px] font-mono-num text-sky-400 font-bold w-5">
                      B{idx + 1}
                    </span>
                    {champ && stat ? (
                      <>
                        <ChampionAvatar name={champ} role={stat.primary_role} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{champ}</div>
                          <div className="text-[10px] font-mono-num text-slate-400">
                            {teamStat
                              ? `Team ${teamStat.wins}/${teamStat.games} · `
                              : ''}
                            {(stat.winrate * 100).toFixed(0)}% ({stat.games}g)
                          </div>
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-slate-500">
                        {isSelected ? 'Click champion to lock pick...' : 'Open Pick Slot'}
                      </span>
                    )}
                  </div>
                  {champ && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        clearSlot({ side: 'blue', kind: 'pick', index: idx });
                      }}
                      className="text-[10px] font-mono-num text-slate-500 hover:text-rose-300 px-1.5 py-0.5 rounded border border-transparent hover:border-rose-500/40"
                    >
                      Clear
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* CENTER: CHAMPION POOL PICKER + FEARLESS LOCKS + LIVE RECOMMENDATIONS */}
        <div className="space-y-4 min-w-0">
          {/* Active Slot & Filters */}
          <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-400">Active Slot:</span>
                <span
                  className={`px-2 py-0.5 rounded font-mono-num font-bold uppercase ${
                    selectedSlot.side === 'blue'
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                      : 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {selectedSlot.side} {selectedSlot.kind} #{selectedSlot.index + 1}
                </span>
              </div>

              <div className="relative flex-1 min-w-[170px] max-w-[240px]">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter 157 champions..."
                  aria-label="Filter champions"
                  className="w-full rounded-lg border border-[#233248] bg-[#0B1018] pl-8 pr-2.5 py-1 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-sky-500"
                />
              </div>
            </div>

            {/* Role Filter Pills */}
            <div className="flex flex-wrap items-center gap-1.5">
              {ROLES_LIST.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setRoleFilter(r)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-mono-num font-semibold border transition inline-flex items-center gap-1 ${
                    roleFilter === r
                      ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                      : 'border-[#1F2D42] bg-[#0B111B] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {r !== 'ALL' && <RoleGlyph role={r} size={11} />}
                  {r}
                </button>
              ))}
            </div>

            {/* Champion Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-1.5 max-h-[268px] overflow-y-auto pr-1">
              {sortedChampions.slice(0, 64).map((champ) => {
                const isFearlessLocked = priorLocks.has(champ.name);
                const isUsedNow = usedInCurrentGame.has(champ.name);
                const disabled = isFearlessLocked || isUsedNow;
                return (
                  <button
                    key={champ.name}
                    type="button"
                    disabled={disabled}
                    data-testid={`champ-btn-${champ.name}`}
                    data-fearless-locked={isFearlessLocked ? 'true' : 'false'}
                    onClick={() => assignChampionToSlot(champ.name)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition flex items-center gap-2 min-w-0 ${
                      isFearlessLocked
                        ? 'border-amber-500/30 bg-amber-950/20 opacity-55 cursor-not-allowed'
                        : isUsedNow
                          ? 'border-slate-800 bg-slate-900/50 opacity-40 cursor-not-allowed'
                          : 'border-[#1E2B3E] bg-[#0B111B] hover:border-sky-400/70 hover:bg-[#132032]'
                    }`}
                  >
                    <ChampionAvatar
                      name={champ.name}
                      role={champ.primary_role}
                      size="xs"
                      locked={disabled}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-semibold text-slate-100 truncate flex items-center gap-1">
                        <span className="truncate">{champ.name}</span>
                        {isFearlessLocked && <Lock className="w-2.5 h-2.5 text-amber-400 shrink-0" />}
                      </div>
                      <div className="text-[10px] font-mono-num text-slate-400">
                        {(champ.winrate * 100).toFixed(0)}% · P+B {(champ.presence_rate * 100).toFixed(0)}%
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Fearless Carryover Strip */}
          {priorLocksByGame.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="text-[11px] font-mono-num uppercase tracking-wider text-amber-300 flex items-center gap-1.5 mb-2">
                <Lock className="w-3.5 h-3.5" />
                Fearless Draft Carryover Locks (Unavailable in Game {currentGame.gameNumber})
              </div>
              <div className="space-y-1.5">
                {priorLocksByGame.map((entry) => (
                  <div key={entry.gameNumber} className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-mono-num text-amber-400 font-bold w-7">
                      G{entry.gameNumber}:
                    </span>
                    {entry.champions.map((c) => (
                      <span
                        key={`${entry.gameNumber}-${c}`}
                        className="px-1.5 py-0.5 rounded bg-[#0C121D] border border-amber-500/25 text-slate-300 font-mono-num"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recommended Next Picks + Priority Target Bans */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-3.5">
              <div className="flex items-center justify-between mb-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-300">
                  <Sparkles className="w-3.5 h-3.5" />
                  Top Model Picks for {activeSideToRecommend === 'blue' ? blueTeamName : redTeamName}
                </div>
                <span className="text-[10px] font-mono-num text-slate-400">Winrate Δ</span>
              </div>
              <div className="space-y-1.5">
                {recommendedPicks.map((rec) => (
                  <div
                    key={rec.champion}
                    className="rounded-lg border border-[#1C2A3D] bg-[#0B111B] px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <RolePill role={rec.primaryRole} />
                        <span className="text-xs font-semibold text-white truncate">
                          {rec.champion}
                        </span>
                        <span className="text-[10px] font-mono-num text-emerald-300 font-bold">
                          {rec.deltaPp >= 0 ? '+' : ''}
                          {rec.deltaPp.toFixed(1)}pp
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {rec.reason} · <span className="font-mono-num text-slate-300">{rec.sampleLabel}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        assignChampionToSlot(rec.champion, {
                          ...selectedSlot,
                          kind: 'pick',
                        })
                      }
                      className="shrink-0 px-2 py-1 rounded bg-sky-500/15 border border-sky-500/40 text-[10px] font-mono-num font-semibold text-sky-300 hover:bg-sky-500/25"
                    >
                      Pick
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-3.5">
              <div className="flex items-center justify-between mb-2">
                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-300">
                  <ShieldAlert className="w-3.5 h-3.5" />
                  Priority Bans vs {activeSideToRecommend === 'blue' ? redTeamName : blueTeamName}
                </div>
                <span className="text-[10px] font-mono-num text-slate-400">Opponent Pool</span>
              </div>
              <div className="space-y-1.5">
                {priorityBans.map((b) => (
                  <div
                    key={b.champion}
                    className="rounded-lg border border-[#1C2A3D] bg-[#0B111B] px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <RolePill role={b.role} />
                        <span className="text-xs font-semibold text-white truncate">
                          {b.champion}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 mt-0.5 truncate">
                        {b.reason}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        assignChampionToSlot(b.champion, {
                          ...selectedSlot,
                          kind: 'ban',
                        })
                      }
                      className="shrink-0 px-2 py-1 rounded bg-rose-500/15 border border-rose-500/40 text-[10px] font-mono-num font-semibold text-rose-300 hover:bg-rose-500/25"
                    >
                      Ban
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* RED SIDE BOARD */}
        <div className="rounded-xl border border-rose-500/30 bg-[#101722] p-3.5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#1D293B] pb-2">
            <div>
              <div className="text-[10px] font-mono-num uppercase tracking-wider text-rose-400">
                Red Side · Counter Pick
              </div>
              <div className="text-sm font-bold text-white">{redTeamName}</div>
            </div>
            <span className="text-xs font-mono-num text-rose-300 font-semibold">
              {redPct.toFixed(1)}%
            </span>
          </div>

          {/* Red Bans */}
          <div>
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-slate-400 mb-1.5">
              Red Bans (5)
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {currentGame.redBans.map((champ, idx) => {
                const isSelected =
                  selectedSlot.side === 'red' &&
                  selectedSlot.kind === 'ban' &&
                  selectedSlot.index === idx;
                const role = champ ? draftModel.champions[champ]?.primary_role : undefined;
                return (
                  <button
                    key={`rb-${idx}`}
                    type="button"
                    data-testid={`red-ban-${idx}`}
                    onClick={() =>
                      champ
                        ? clearSlot({ side: 'red', kind: 'ban', index: idx })
                        : setSelectedSlot({ side: 'red', kind: 'ban', index: idx })
                    }
                    className={`rounded-lg border p-1.5 text-center transition flex flex-col items-center justify-center min-h-[54px] ${
                      isSelected
                        ? 'border-rose-400 bg-rose-500/15 ring-1 ring-rose-400/50'
                        : champ
                          ? 'border-slate-700 bg-[#0B1018] hover:border-rose-400/60'
                          : 'border-dashed border-slate-700/80 bg-[#0B1018]/60 hover:border-rose-500/50'
                    }`}
                    title={champ ? `${champ} (click to remove ban)` : `Select Red Ban ${idx + 1}`}
                  >
                    {champ ? (
                      <>
                        <ChampionAvatar name={champ} role={role} size="xs" locked />
                        <span className="text-[9px] text-slate-300 truncate w-full mt-1 line-through decoration-rose-400/70">
                          {champ}
                        </span>
                      </>
                    ) : (
                      <span className="text-[10px] font-mono-num text-slate-500">R{idx + 1}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Red Picks */}
          <div className="space-y-1.5">
            <div className="text-[10px] font-mono-num uppercase tracking-wider text-slate-400">
              Red Picks (5)
            </div>
            {currentGame.redPicks.map((champ, idx) => {
              const isSelected =
                selectedSlot.side === 'red' &&
                selectedSlot.kind === 'pick' &&
                selectedSlot.index === idx;
              const stat = champ ? draftModel.champions[champ] : undefined;
              const teamStat = champ ? draftModel.teams[redTeamId]?.champion_pool_map[champ] : undefined;
              return (
                <div
                  key={`rp-${idx}`}
                  data-testid={`red-pick-${idx}`}
                  onClick={() => setSelectedSlot({ side: 'red', kind: 'pick', index: idx })}
                  className={`rounded-lg border px-2.5 py-2 cursor-pointer transition flex items-center justify-between gap-2 ${
                    isSelected
                      ? 'border-rose-400 bg-rose-500/15 ring-1 ring-rose-400/40'
                      : 'border-[#1E2C40] bg-[#0B111B] hover:border-rose-500/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-[10px] font-mono-num text-rose-400 font-bold w-5">
                      R{idx + 1}
                    </span>
                    {champ && stat ? (
                      <>
                        <ChampionAvatar name={champ} role={stat.primary_role} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-white truncate">{champ}</div>
                          <div className="text-[10px] font-mono-num text-slate-400">
                            {teamStat
                              ? `Team ${teamStat.wins}/${teamStat.games} · `
                              : ''}
                            {(stat.winrate * 100).toFixed(0)}% ({stat.games}g)
                          </div>
                        </div>
                      </>
                    ) : (
                      <span className="text-xs text-slate-500">
                        {isSelected ? 'Click champion to lock pick...' : 'Open Pick Slot'}
                      </span>
                    )}
                  </div>
                  {champ && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        clearSlot({ side: 'red', kind: 'pick', index: idx });
                      }}
                      className="text-[10px] font-mono-num text-slate-500 hover:text-rose-300 px-1.5 py-0.5 rounded border border-transparent hover:border-rose-500/40"
                    >
                      Clear
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Row: Active Pair/Counter Provenance + Data-Backed "How to Win" Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Active Synergies & Matchup Counters */}
        <div className="lg:col-span-5 rounded-xl border border-[#1D293B] bg-[#101722] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5">
              <TrendingUp className="w-4 h-4 text-sky-400" />
              Live Synergy &amp; Counter Evidence
            </h3>
            <span className="text-[11px] font-mono-num text-slate-400">
              {evaluation.activeSynergies.length} duos · {evaluation.activeCounters.length} H2H
            </span>
          </div>

          {evaluation.activeCounters.length === 0 && evaluation.activeSynergies.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-700/80 bg-[#0B111B] p-4 text-xs text-slate-400">
              Lock picks on Blue &amp; Red sides (or load an official GRID Bo5 series above) to
              inspect verified duo synergies and head-to-head matchup counters with match IDs.
            </div>
          ) : (
            <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
              {evaluation.activeCounters.slice(0, 6).map((c) => (
                <button
                  key={`${c.blue}-${c.red}`}
                  type="button"
                  onClick={() =>
                    onOpenProvenance({
                      title: `${c.blue} vs ${c.red} Head-to-Head`,
                      subtitle: `Historical GRID pro matchup across ${c.games} completed games`,
                      sampleLabel: `${c.blueWins}/${c.games} Blue WR (${(c.winrate * 100).toFixed(1)}%)`,
                      matches: [],
                      refs: c.refs,
                    })
                  }
                  className="w-full text-left rounded-lg border border-[#1E2C40] bg-[#0B111B] hover:border-sky-500/50 px-3 py-2 flex items-center justify-between gap-2 transition"
                >
                  <div className="text-xs">
                    <span className="text-sky-300 font-semibold">{c.blue}</span>
                    <span className="text-slate-500 mx-1.5">vs</span>
                    <span className="text-rose-300 font-semibold">{c.red}</span>
                    <span className="ml-2 text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                      {c.blueWins}/{c.games}g
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono-num text-xs">
                    <span className={c.impactPp >= 0 ? 'text-sky-300' : 'text-rose-300'}>
                      {c.impactPp >= 0 ? '+' : ''}
                      {c.impactPp.toFixed(1)}pp
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  </div>
                </button>
              ))}
              {evaluation.activeSynergies.slice(0, 4).map((s) => (
                <button
                  key={`${s.side}-${s.pair[0]}-${s.pair[1]}`}
                  type="button"
                  onClick={() =>
                    onOpenProvenance({
                      title: `${s.pair[0]} + ${s.pair[1]} Duo Synergy`,
                      subtitle: `Same-team GRID pro pairing (${s.side.toUpperCase()} side)`,
                      sampleLabel: `${s.wins}/${s.games} wins (${(s.winrate * 100).toFixed(1)}%)`,
                      matches: [],
                      refs: s.refs,
                    })
                  }
                  className="w-full text-left rounded-lg border border-[#1E2C40] bg-[#0B111B] hover:border-emerald-500/50 px-3 py-2 flex items-center justify-between gap-2 transition"
                >
                  <div className="text-xs">
                    <span
                      className={`text-[10px] font-mono-num uppercase mr-1.5 ${
                        s.side === 'blue' ? 'text-sky-400' : 'text-rose-400'
                      }`}
                    >
                      [{s.side}]
                    </span>
                    <span className="text-slate-100 font-semibold">
                      {s.pair[0]} + {s.pair[1]}
                    </span>
                    <span className="ml-2 text-[10px] font-mono-num px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">
                      {s.wins}/{s.games}g
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 font-mono-num text-xs">
                    <span className={s.impactPp >= 0 ? 'text-sky-300' : 'text-rose-300'}>
                      {s.impactPp >= 0 ? '+' : ''}
                      {s.impactPp.toFixed(1)}pp
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Data-Backed "How to Win" Counter Insights */}
        <div className="lg:col-span-7 rounded-xl border border-[#1D293B] bg-[#101722] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100 inline-flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              Data-Backed &ldquo;How to Win&rdquo; vs {opponentProfile?.name || redTeamName}
            </h3>
            <span className="text-[11px] font-mono-num text-slate-400">
              Click any card for GRID match IDs
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {counterInsights.slice(0, 4).map((insight) => (
              <button
                key={insight.id}
                type="button"
                data-testid={`how-to-win-card-${insight.id}`}
                onClick={() =>
                  onOpenProvenance({
                    title: insight.headline,
                    subtitle: insight.detail,
                    sampleLabel: `n=${insight.sample_n}/${insight.sample_total} games`,
                    matches: insight.provenance,
                  })
                }
                className="text-left rounded-lg border border-[#1E2C40] bg-[#0B111B] hover:border-sky-500/60 p-3 transition flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono-num font-bold ${
                        insight.priority === 'HIGH'
                          ? 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                          : 'bg-sky-500/15 text-sky-300 border border-sky-500/40'
                      }`}
                    >
                      {insight.priority} · {insight.category.replace('_', ' ')}
                    </span>
                    <span className="text-[10px] font-mono-num text-emerald-300 bg-emerald-500/10 border border-emerald-500/30 px-1.5 py-0.5 rounded">
                      n={insight.sample_n}/{insight.sample_total}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-slate-100 leading-snug">
                    {insight.headline}
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 leading-relaxed">
                    {insight.detail}
                  </p>
                </div>
                <div className="text-[10px] font-mono-num text-sky-400 flex items-center justify-between pt-1 border-t border-slate-800/70">
                  <span>
                    Verify {insight.provenance.length} match IDs
                  </span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
