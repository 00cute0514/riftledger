import { useEffect, useMemo, useState } from 'react';
import {
  Database,
  FileText,
  Layers,
  Map as MapIcon,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  Bo5Preset,
  DraftModelData,
  GameDraftState,
  OverviewData,
  ProvenanceDrawerPayload,
  TeamScoutingProfile,
} from './types/grid';
import { FearlessDraftModule } from './components/FearlessDraftModule';
import { MacroScoutingModule } from './components/MacroScoutingModule';
import { CoachBriefModule } from './components/CoachBriefModule';
import { ProvenanceDrawer } from './components/ProvenanceDrawer';

const CLOUD9_ID = '47351';
const DEFAULT_OPPONENT_ID = '340'; // FlyQuest (primary LCS rival)

type ActiveTab = 'draft' | 'scouting' | 'brief';

function createEmptyBo5(): GameDraftState[] {
  return [1, 2, 3, 4, 5].map((gameNumber) => ({
    gameNumber,
    blueBans: [null, null, null, null, null],
    redBans: [null, null, null, null, null],
    bluePicks: [null, null, null, null, null],
    redPicks: [null, null, null, null, null],
  }));
}

function pad5(items: string[]): (string | null)[] {
  const out: (string | null)[] = [null, null, null, null, null];
  for (let i = 0; i < Math.min(items.length, 5); i += 1) {
    out[i] = items[i] || null;
  }
  return out;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('draft');
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [draftModel, setDraftModel] = useState<DraftModelData | null>(null);
  const [teamCache, setTeamCache] = useState<Record<string, TeamScoutingProfile>>({});
  const [loadError, setLoadError] = useState<string | null>(null);

  const [opponentId, setOpponentId] = useState<string>(DEFAULT_OPPONENT_ID);
  const [selfScoutMode, setSelfScoutMode] = useState<boolean>(false);
  const [cloud9OnBlue, setCloud9OnBlue] = useState<boolean>(true);

  const [activePatch, setActivePatch] = useState<string>('ALL');
  const [activeSide, setActiveSide] = useState<'all' | 'blue' | 'red'>('all');

  const [seriesGames, setSeriesGames] = useState<GameDraftState[]>(createEmptyBo5);
  const [activeGameIndex, setActiveGameIndex] = useState<number>(0);
  const [provenance, setProvenance] = useState<ProvenanceDrawerPayload | null>(null);

  // Initial load: overview + draft_model + Cloud9 Kia + default opponent
  useEffect(() => {
    let cancelled = false;
    async function boot() {
      try {
        const [ovRes, dmRes] = await Promise.all([
          fetch('./data/overview.json'),
          fetch('./data/draft_model.json'),
        ]);
        if (!ovRes.ok || !dmRes.ok) {
          throw new Error(`Dataset HTTP error (${ovRes.status}/${dmRes.status})`);
        }
        const [ovJson, dmJson]: [OverviewData, DraftModelData] = await Promise.all([
          ovRes.json(),
          dmRes.json(),
        ]);
        if (cancelled) return;
        setOverview(ovJson);
        setDraftModel(dmJson);

        // Pre-populate Game 1 from the latest Cloud9 Kia vs FlyQuest Bo5 if available,
        // while keeping Games 2..5 interactive for Fearless Draft progression
        const c9Fly = ovJson.bo5_presets.find(
          (p) => p.team_ids.includes(CLOUD9_ID) && p.team_ids.includes(DEFAULT_OPPONENT_ID),
        );
        if (c9Fly && c9Fly.games.length >= 2) {
          const seeded = createEmptyBo5();
          const g1 = c9Fly.games[0];
          seeded[0] = {
            gameNumber: 1,
            blueBans: pad5(g1.blue_bans),
            redBans: pad5(g1.red_bans),
            bluePicks: pad5(g1.blue_picks),
            redPicks: pad5(g1.red_picks),
          };
          setSeriesGames(seeded);
          setCloud9OnBlue(g1.blue_team_id === CLOUD9_ID);
        }
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load GRID analytics');
        }
      }
    }
    boot();
    return () => {
      cancelled = true;
    };
  }, []);

  // On-demand fetch & cache for Cloud9 Kia + currently selected opponent
  useEffect(() => {
    const neededIds = [CLOUD9_ID, opponentId].filter((id) => Boolean(id) && !teamCache[id]);
    if (neededIds.length === 0) return;

    let cancelled = false;
    Promise.all(
      neededIds.map(async (tid) => {
        const res = await fetch(`./data/teams/${tid}.json`);
        if (!res.ok) throw new Error(`Failed to fetch team ${tid}`);
        const json: TeamScoutingProfile = await res.json();
        return [tid, json] as const;
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        setTeamCache((prev) => {
          const next = { ...prev };
          for (const [tid, profile] of entries) {
            next[tid] = profile;
          }
          return next;
        });
      })
      .catch((err) => {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load team profile');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [opponentId, teamCache]);

  const blueTeamId = cloud9OnBlue ? CLOUD9_ID : opponentId;
  const redTeamId = cloud9OnBlue ? opponentId : CLOUD9_ID;
  const focusTeamId = selfScoutMode ? CLOUD9_ID : opponentId;

  const focusProfile = teamCache[focusTeamId] ?? null;
  const cloud9Profile = teamCache[CLOUD9_ID] ?? null;

  const sortedOpponents = useMemo(() => {
    if (!overview) return [];
    return overview.teams_index.filter((t) => t.team_id !== CLOUD9_ID);
  }, [overview]);

  const handleLoadPreset = (preset: Bo5Preset) => {
    const otherTeam = preset.team_ids.find((id) => id !== CLOUD9_ID) || preset.team_ids[0];
    if (otherTeam) {
      setOpponentId(otherTeam);
      setSelfScoutMode(false);
    }
    const nextGames = createEmptyBo5();
    preset.games.forEach((pg, idx) => {
      if (idx < 5) {
        nextGames[idx] = {
          gameNumber: idx + 1,
          blueBans: pad5(pg.blue_bans),
          redBans: pad5(pg.red_bans),
          bluePicks: pad5(pg.blue_picks),
          redPicks: pad5(pg.red_picks),
        };
      }
    });
    if (preset.games[0]) {
      setCloud9OnBlue(preset.games[0].blue_team_id === CLOUD9_ID);
    }
    setSeriesGames(nextGames);
    setActiveGameIndex(0);
  };

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-[#090E16]">
        <div className="max-w-md rounded-xl border border-rose-500/40 bg-[#101722] p-5 space-y-2">
          <div className="text-sm font-bold text-rose-300">Dataset Load Error</div>
          <p className="text-xs text-slate-300">{loadError}</p>
        </div>
      </div>
    );
  }

  if (!overview || !draftModel || !focusProfile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#090E16]">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 rounded-full border-2 border-[#00AEEF] border-t-transparent animate-spin mx-auto" />
          <div className="text-xs font-mono-num text-slate-400">
            Loading verified GRID LoL analytics (1,697 games)...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#090E16] text-[#EAF1FA]">
      {/* Compact Broadcast Coaching Room Header */}
      <header className="sticky top-0 z-30 border-b border-[#1A2536] bg-[#0B1018]/95 backdrop-blur-md no-print">
        <div className="max-w-[1640px] mx-auto px-4 h-14 flex items-center justify-between gap-3">
          {/* Brand */}
          <div className="flex items-center gap-2.5 shrink-0">
            <svg width="28" height="28" viewBox="0 0 64 64" fill="none" aria-hidden="true">
              <rect width="64" height="64" rx="14" fill="#101826" />
              <rect x="3" y="3" width="58" height="58" rx="11" stroke="#00AEEF" strokeWidth="2.5" strokeOpacity="0.8" />
              <path d="M16 44 L32 16 L48 44 Z" stroke="#00AEEF" strokeWidth="3.2" fill="#00AEEF" fillOpacity="0.16" />
              <circle cx="32" cy="34" r="5" fill="#EAF1FA" />
            </svg>
            <div className="leading-tight">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold tracking-tight text-white">RiftLedger</span>
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-[10px] font-mono-num font-semibold text-sky-300">
                  C9 KIA WAR ROOM
                </span>
              </div>
              <div className="text-[10px] font-mono-num text-slate-400 hidden md:block">
                {overview.dataset_meta.valid_games.toLocaleString()} GRID Games · {overview.dataset_meta.total_series_files} Series · {overview.dataset_meta.teams_count} Teams
              </div>
            </div>
          </div>

          {/* 3-Module Navigation Tabs */}
          <nav className="inline-flex rounded-lg border border-[#1E2C40] bg-[#0E1521] p-0.5 shrink-0" aria-label="Primary modules">
            {(
              [
                { id: 'draft', label: 'Fearless Draft', icon: Layers },
                { id: 'scouting', label: 'Macro Scouting', icon: MapIcon },
                { id: 'brief', label: 'Coach Brief', icon: FileText },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  data-testid={`nav-tab-${tab.id}`}
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition whitespace-nowrap ${
                    active
                      ? 'bg-[#00AEEF] text-[#04101A]'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Opponent Selector + Cloud9 Self-Scout Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            <select
              aria-label="Select opponent team"
              data-testid="opponent-selector"
              value={opponentId}
              onChange={(e) => {
                setOpponentId(e.target.value);
                setSelfScoutMode(false);
                setActivePatch('ALL');
                setActiveSide('all');
              }}
              className="rounded-lg border border-[#24354C] bg-[#0E1521] px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:outline-none focus:border-sky-500 max-w-[195px]"
            >
              {sortedOpponents.map((t) => (
                <option key={t.team_id} value={t.team_id}>
                  vs {t.name} ({t.games}g · {t.region.split('/')[0].trim()})
                </option>
              ))}
            </select>

            <button
              type="button"
              data-testid="self-scout-toggle"
              onClick={() => {
                setSelfScoutMode((v) => !v);
                setActivePatch('ALL');
                setActiveSide('all');
              }}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition whitespace-nowrap ${
                selfScoutMode
                  ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                  : 'border-[#24354C] bg-[#0E1521] text-slate-300 hover:border-sky-500/50 hover:text-sky-200'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>C9 Self-Scout</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-[1640px] w-full mx-auto px-4 py-4">
        {activeTab === 'draft' && (
          <FearlessDraftModule
            overview={overview}
            draftModel={draftModel}
            blueTeamId={blueTeamId}
            redTeamId={redTeamId}
            blueProfile={teamCache[blueTeamId] ?? null}
            redProfile={teamCache[redTeamId] ?? null}
            seriesGames={seriesGames}
            activeGameIndex={activeGameIndex}
            onChangeGameIndex={setActiveGameIndex}
            onUpdateSeriesGames={setSeriesGames}
            onLoadPreset={handleLoadPreset}
            onSwapSides={() => setCloud9OnBlue((v) => !v)}
            onOpenProvenance={setProvenance}
          />
        )}

        {activeTab === 'scouting' && (
          <MacroScoutingModule
            overview={overview}
            profile={focusProfile}
            selfScoutMode={selfScoutMode}
            activePatch={activePatch}
            activeSide={activeSide}
            onChangePatch={setActivePatch}
            onChangeSide={setActiveSide}
            onOpenProvenance={setProvenance}
          />
        )}

        {activeTab === 'brief' && (
          <CoachBriefModule
            overview={overview}
            draftModel={draftModel}
            focusTeam={focusProfile}
            cloud9Team={cloud9Profile}
            selfScoutMode={selfScoutMode}
            activePatch={activePatch}
            activeSide={activeSide}
            blueTeamId={blueTeamId}
            redTeamId={redTeamId}
            seriesGames={seriesGames}
            activeGameIndex={activeGameIndex}
          />
        )}
      </main>

      {/* Compact Grounded Footer */}
      <footer className="border-t border-[#182232] bg-[#0B1018] px-4 py-2.5 text-[11px] font-mono-num text-slate-400 no-print">
        <div className="max-w-[1640px] mx-auto flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2">
            <Database className="w-3.5 h-3.5 text-sky-400" />
            <span>
              Official GRID LoL Telemetry ({overview.dataset_meta.date_min} – {overview.dataset_meta.date_max}) ·{' '}
              {overview.dataset_meta.hygiene.invalid_sessions_skipped} invalid sessions &amp;{' '}
              {overview.dataset_meta.hygiene.rolled_back_games} rolled-back game excluded
            </span>
          </div>
          <div className="inline-flex items-center gap-2">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
            <span>Team NoA · MIT License · Built with JetBrains PyCharm · Not endorsed by Riot Games</span>
          </div>
        </div>
      </footer>

      <ProvenanceDrawer payload={provenance} onClose={() => setProvenance(null)} />
    </div>
  );
}
