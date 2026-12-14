import React, { useState } from 'react';
import type { EarlyKillPoint, TeamSliceMetrics } from '../types/grid';
import { formatClock } from '../lib/draftEngine';

// Official GRID Summoner's Rift bounds: x in [0, 15000], y in [-300, 14700]
const MAP_SIZE = 420;
const PAD = 18;
const INNER = MAP_SIZE - PAD * 2;

function toSvg(x: number, y: number): { sx: number; sy: number } {
  const nx = Math.min(Math.max(x / 15000, 0), 1);
  const ny = Math.min(Math.max((y + 300) / 15000, 0), 1);
  return {
    sx: Number((PAD + nx * INNER).toFixed(1)),
    sy: Number((PAD + (1 - ny) * INNER).toFixed(1)),
  };
}

interface TacticalRiftMapProps {
  teamName: string;
  slice: TeamSliceMetrics;
  activeSide: 'all' | 'blue' | 'red';
  onInspectKill?: (kill: EarlyKillPoint) => void;
}

export const TacticalRiftMap: React.FC<TacticalRiftMapProps> = ({
  teamName,
  slice,
  activeSide,
  onInspectKill,
}) => {
  const [showPath, setShowPath] = useState(true);
  const [showKills, setShowKills] = useState(true);
  const [hoveredKill, setHoveredKill] = useState<EarlyKillPoint | null>(null);

  const baronPit = toSvg(4950, 10400);
  const dragonPit = toSvg(9860, 4410);
  const blueBase = toSvg(1200, 1100);
  const redBase = toSvg(13800, 13400);

  const bluePathPts = slice.jungle_path_blue
    .map((pt) => {
      const { sx, sy } = toSvg(pt.x, pt.y);
      return `${sx},${sy}`;
    })
    .join(' ');

  const redPathPts = slice.jungle_path_red
    .map((pt) => {
      const { sx, sy } = toSvg(pt.x, pt.y);
      return `${sx},${sy}`;
    })
    .join(' ');

  const killsToRender = slice.early_kill_points.filter(
    (k) => activeSide === 'all' || k.side === activeSide,
  );

  const vg3Conv =
    slice.voidgrub_3plus_games > 0
      ? Math.round((slice.voidgrub_3plus_wins / slice.voidgrub_3plus_games) * 100)
      : 0;
  const fdrConv =
    slice.first_dragon_games > 0
      ? Math.round((slice.first_dragon_wins / slice.first_dragon_games) * 100)
      : 0;

  return (
    <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-4 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-mono-num uppercase tracking-wider text-sky-400">
            Schematic Summoner&apos;s Rift Telemetry
          </div>
          <h3 className="text-sm font-semibold text-slate-100">
            {teamName} — Early Pathing, Kills (0–14m) &amp; Objectives
          </h3>
        </div>
        <div className="flex items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => setShowPath((v) => !v)}
            className={`px-2 py-1 rounded border font-medium transition ${
              showPath
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            Jungle Vector
          </button>
          <button
            type="button"
            onClick={() => setShowKills((v) => !v)}
            className={`px-2 py-1 rounded border font-medium transition ${
              showKills
                ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                : 'border-slate-700 bg-slate-900/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            Kills ({killsToRender.length})
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,360px)_1fr] gap-4 items-start">
        <div className="relative rounded-lg border border-[#1E2B3E] bg-[#090F18] p-2">
          <svg
            viewBox={`0 0 ${MAP_SIZE} ${MAP_SIZE}`}
            className="w-full h-auto block select-none"
            role="img"
            aria-label={`Tactical Summoner's Rift map for ${teamName}`}
          >
            <defs>
              <pattern id="riftGrid" width="32" height="32" patternUnits="userSpaceOnUse">
                <path
                  d="M 32 0 L 0 0 0 32"
                  fill="none"
                  stroke="#182436"
                  strokeWidth="0.7"
                />
              </pattern>
              <marker
                id="arrowBlue"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#00AEEF" />
              </marker>
              <marker
                id="arrowRed"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerWidth="5"
                markerHeight="5"
                orient="auto-start-reverse"
              >
                <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#E5484D" />
              </marker>
            </defs>

            {/* Map Arena Frame */}
            <rect
              x={PAD}
              y={PAD}
              width={INNER}
              height={INNER}
              rx="10"
              fill="#0B1320"
              stroke="#24344D"
              strokeWidth="1.5"
            />
            <rect
              x={PAD}
              y={PAD}
              width={INNER}
              height={INNER}
              rx="10"
              fill="url(#riftGrid)"
              opacity="0.7"
            />

            {/* Schematic Lanes */}
            {/* Top & Bot outer perimeter corridors */}
            <path
              d={`M ${blueBase.sx} ${blueBase.sy} L ${PAD + 28} ${PAD + 28} L ${redBase.sx} ${redBase.sy}`}
              fill="none"
              stroke="#23344C"
              strokeWidth="14"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d={`M ${blueBase.sx} ${blueBase.sy} L ${MAP_SIZE - PAD - 28} ${MAP_SIZE - PAD - 28} L ${redBase.sx} ${redBase.sy}`}
              fill="none"
              stroke="#23344C"
              strokeWidth="14"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Mid Lane */}
            <line
              x1={blueBase.sx}
              y1={blueBase.sy}
              x2={redBase.sx}
              y2={redBase.sy}
              stroke="#23344C"
              strokeWidth="12"
              strokeLinecap="round"
            />

            {/* River Diagonal */}
            <path
              d={`M ${PAD + 58} ${PAD + 58} Q ${MAP_SIZE / 2 - 12} ${MAP_SIZE / 2 + 12} ${MAP_SIZE - PAD - 58} ${MAP_SIZE - PAD - 58}`}
              fill="none"
              stroke="#0F2D45"
              strokeWidth="22"
              strokeLinecap="round"
              opacity="0.72"
            />
            <line
              x1={PAD + 64}
              y1={PAD + 64}
              x2={MAP_SIZE - PAD - 64}
              y2={MAP_SIZE - PAD - 64}
              stroke="#1C4F72"
              strokeWidth="1"
              strokeDasharray="4 4"
            />

            {/* Blue / Red Nexus Markers */}
            <circle cx={blueBase.sx} cy={blueBase.sy} r="13" fill="#00AEEF" fillOpacity="0.18" stroke="#00AEEF" strokeWidth="1.6" />
            <text x={blueBase.sx} y={blueBase.sy + 3.5} textAnchor="middle" fill="#7DD3FC" fontSize="9" fontWeight="700">
              BLU
            </text>
            <circle cx={redBase.sx} cy={redBase.sy} r="13" fill="#E5484D" fillOpacity="0.18" stroke="#E5484D" strokeWidth="1.6" />
            <text x={redBase.sx} y={redBase.sy + 3.5} textAnchor="middle" fill="#FDA4AF" fontSize="9" fontWeight="700">
              RED
            </text>

            {/* Lane Labels */}
            <text x={PAD + 34} y={PAD + 15} fill="#64748B" fontSize="9" fontWeight="600">
              TOP ({slice.plates_avg.top.toFixed(2)} pl)
            </text>
            <text x={MAP_SIZE / 2 - 44} y={MAP_SIZE / 2 - 18} textAnchor="middle" fill="#7C8FA6" fontSize="9" fontWeight="600">
              MID ({slice.plates_avg.mid.toFixed(2)} pl)
            </text>
            <text x={MAP_SIZE - PAD - 34} y={MAP_SIZE - PAD - 8} textAnchor="end" fill="#64748B" fontSize="9" fontWeight="600">
              BOT ({slice.plates_avg.bot.toFixed(2)} pl)
            </text>

            {/* Objective Pit Markers */}
            <g>
              <circle cx={baronPit.sx} cy={baronPit.sy} r="16" fill="#F59E0B" fillOpacity="0.14" stroke="#F59E0B" strokeWidth="1.4" />
              <text x={baronPit.sx} y={baronPit.sy - 2} textAnchor="middle" fill="#FCD34D" fontSize="8" fontWeight="700">
                GRUB
              </text>
              <text x={baronPit.sx} y={baronPit.sy + 8} textAnchor="middle" fill="#FEF3C7" fontSize="8.5" fontWeight="700">
                {Math.round(slice.first_voidgrub_rate * 100)}%
              </text>
            </g>

            <g>
              <circle cx={dragonPit.sx} cy={dragonPit.sy} r="16" fill="#10B981" fillOpacity="0.14" stroke="#10B981" strokeWidth="1.4" />
              <text x={dragonPit.sx} y={dragonPit.sy - 2} textAnchor="middle" fill="#6EE7B7" fontSize="8" fontWeight="700">
                DRK
              </text>
              <text x={dragonPit.sx} y={dragonPit.sy + 8} textAnchor="middle" fill="#D1FAE5" fontSize="8.5" fontWeight="700">
                {Math.round(slice.first_dragon_rate * 100)}%
              </text>
            </g>

            {/* Early Jungle Pathing Vectors (1:30 - 4:30) */}
            {showPath && (activeSide === 'all' || activeSide === 'blue') && bluePathPts && (
              <polyline
                points={bluePathPts}
                fill="none"
                stroke="#00AEEF"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                markerEnd="url(#arrowBlue)"
                opacity="0.92"
              />
            )}
            {showPath && (activeSide === 'all' || activeSide === 'red') && redPathPts && (
              <polyline
                points={redPathPts}
                fill="none"
                stroke="#E5484D"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="5 3"
                markerEnd="url(#arrowRed)"
                opacity="0.9"
              />
            )}

            {/* Early Kills (0-14m real GRID positions) */}
            {showKills &&
              killsToRender.map((kill, idx) => {
                const { sx, sy } = toSvg(kill.x, kill.y);
                const isFb = kill.first_blood;
                const fill = kill.side === 'blue' ? '#38BDF8' : '#FB7185';
                return (
                  <g
                    key={`${kill.series_id}-${kill.game_number}-${kill.sec}-${idx}`}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredKill(kill)}
                    onMouseLeave={() => setHoveredKill(null)}
                    onClick={() => onInspectKill?.(kill)}
                  >
                    {isFb && (
                      <circle cx={sx} cy={sy} r="6.5" fill="none" stroke="#F59E0B" strokeWidth="1.4" />
                    )}
                    <circle
                      cx={sx}
                      cy={sy}
                      r={isFb ? 3.4 : 2.7}
                      fill={fill}
                      fillOpacity={isFb ? 0.95 : 0.72}
                      stroke="#090E16"
                      strokeWidth="0.7"
                    />
                  </g>
                );
              })}
          </svg>

          {hoveredKill && (
            <div className="mt-1.5 rounded bg-[#131E2E] border border-slate-700/80 px-2.5 py-1.5 text-[11px] font-mono-num text-slate-200 flex items-center justify-between gap-2">
              <span>
                {hoveredKill.first_blood ? 'FIRST BLOOD · ' : 'EARLY KILL · '}
                {formatClock(hoveredKill.sec)} vs {hoveredKill.opponent}
              </span>
              <span className="text-sky-400">
                #{hoveredKill.series_id} G{hoveredKill.game_number}
              </span>
            </div>
          )}
        </div>

        {/* Tactical Telemetry Readout Column */}
        <div className="flex flex-col gap-3 min-w-0">
          <div className="rounded-lg border border-[#1E2B3E] bg-[#0C121D] p-3">
            <div className="text-[11px] font-mono-num uppercase tracking-wider text-slate-400 mb-2">
              Early Jungle Clear &amp; River Bias
            </div>
            <div className="space-y-2.5 text-xs">
              <div>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>Opening Quadrant (1:30 Start)</span>
                  <span className="font-mono-num text-slate-400">n={slice.start_sample}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden flex">
                  <div
                    className="bg-amber-400"
                    style={{ width: `${Math.round(slice.top_start_rate * 100)}%` }}
                  />
                  <div className="bg-sky-400 flex-1" />
                </div>
                <div className="flex justify-between text-[11px] font-mono-num mt-1">
                  <span className="text-amber-300">
                    Top-side {Math.round(slice.top_start_rate * 100)}% ({slice.top_start_count})
                  </span>
                  <span className="text-sky-300">
                    Bot-side {Math.round((1 - slice.top_start_rate) * 100)}% ({slice.bot_start_count})
                  </span>
                </div>
              </div>

              <div>
                <div className="flex justify-between text-slate-300 mb-1">
                  <span>First Scuttle Contest ({formatClock(slice.avg_first_scuttle_sec)} avg)</span>
                  <span className="font-mono-num text-slate-400">n={slice.scuttle_sample}</span>
                </div>
                <div className="h-2 rounded-full bg-slate-800 overflow-hidden flex">
                  <div
                    className="bg-amber-400"
                    style={{ width: `${Math.round(slice.top_scuttle_rate * 100)}%` }}
                  />
                  <div className="bg-emerald-400 flex-1" />
                </div>
                <div className="flex justify-between text-[11px] font-mono-num mt-1">
                  <span className="text-amber-300">
                    Top River {Math.round(slice.top_scuttle_rate * 100)}% ({slice.top_scuttle_count})
                  </span>
                  <span className="text-emerald-300">
                    Bot River {Math.round((1 - slice.top_scuttle_rate) * 100)}% ({slice.bot_scuttle_count})
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-[#1E2B3E] bg-[#0C121D] p-3">
            <div className="text-[11px] font-mono-num uppercase tracking-wider text-slate-400 mb-2">
              Objective Timing &amp; Win Conversion
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded bg-[#111A29] border border-slate-800/80 p-2">
                <div className="text-[10px] font-mono-num text-amber-400">VOIDGRUBS</div>
                <div className="text-sm font-mono-num font-bold text-slate-100 mt-0.5">
                  {(slice.first_voidgrub_rate * 100).toFixed(1)}% 1st
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  Avg {formatClock(slice.avg_first_voidgrub_sec)} · 3+ WR {vg3Conv}% ({slice.voidgrub_3plus_wins}/{slice.voidgrub_3plus_games})
                </div>
              </div>
              <div className="rounded bg-[#111A29] border border-slate-800/80 p-2">
                <div className="text-[10px] font-mono-num text-emerald-400">FIRST DRAGON</div>
                <div className="text-sm font-mono-num font-bold text-slate-100 mt-0.5">
                  {(slice.first_dragon_rate * 100).toFixed(1)}% 1st
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  Avg {formatClock(slice.avg_first_dragon_sec)} · Conv {fdrConv}% ({slice.first_dragon_wins}/{slice.first_dragon_games})
                </div>
              </div>
              <div className="rounded bg-[#111A29] border border-slate-800/80 p-2">
                <div className="text-[10px] font-mono-num text-sky-400">RIFT HERALD</div>
                <div className="text-sm font-mono-num font-bold text-slate-100 mt-0.5">
                  {(slice.first_herald_rate * 100).toFixed(1)}%
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  Avg {formatClock(slice.avg_first_herald_sec)} · 1st Tower {(slice.first_tower_rate * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded bg-[#111A29] border border-slate-800/80 p-2">
                <div className="text-[10px] font-mono-num text-rose-400">BARON &amp; ATAKHAN</div>
                <div className="text-sm font-mono-num font-bold text-slate-100 mt-0.5">
                  {(slice.first_baron_rate * 100).toFixed(1)}% 1st
                </div>
                <div className="text-[11px] text-slate-400 font-mono-num">
                  BPP {slice.avg_baron_power_play != null ? `+${Math.round(slice.avg_baron_power_play)}g` : '—'} · Atakhan {(slice.first_atakhan_rate * 100).toFixed(0)}%
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 px-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 bg-[#00AEEF] inline-block" /> Blue-side JGL path
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-4 h-0.5 border-t-2 border-dashed border-[#E5484D] inline-block" /> Red-side JGL path
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full border border-amber-400 inline-block" /> First Blood
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
