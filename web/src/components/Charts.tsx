import React from 'react';
import type { FearlessGlobalPoint } from '../types/grid';

export const GoldTimelineChart: React.FC<{
  timeline: { min: number; gd: number; n: number }[];
  blueTimeline?: { min: number; gd: number; n: number }[];
  redTimeline?: { min: number; gd: number; n: number }[];
  compareSides?: boolean;
}> = ({ timeline, blueTimeline, redTimeline, compareSides = false }) => {
  const W = 420;
  const H = 172;
  const PL = 46;
  const PR = 18;
  const PT = 18;
  const PB = 28;
  const innerW = W - PL - PR;
  const innerH = H - PT - PB;

  const allVals = [
    ...timeline.map((p) => p.gd),
    ...(compareSides && blueTimeline ? blueTimeline.map((p) => p.gd) : []),
    ...(compareSides && redTimeline ? redTimeline.map((p) => p.gd) : []),
    600,
    -600,
  ];
  const maxAbs = Math.max(800, Math.ceil(Math.max(...allVals.map(Math.abs)) / 400) * 400);

  const xPos = (idx: number, len: number) =>
    PL + (len <= 1 ? 0 : (idx / (len - 1)) * innerW);
  const yPos = (val: number) => PT + ((maxAbs - val) / (2 * maxAbs)) * innerH;
  const zeroY = yPos(0);

  const makePoints = (arr: { min: number; gd: number }[]) =>
    arr.map((pt, idx) => `${xPos(idx, arr.length).toFixed(1)},${yPos(pt.gd).toFixed(1)}`).join(' ');

  const mainPts = makePoints(timeline);
  const areaPath =
    timeline.length > 0
      ? `M ${xPos(0, timeline.length)} ${zeroY} ` +
        timeline
          .map((pt, idx) => `L ${xPos(idx, timeline.length).toFixed(1)} ${yPos(pt.gd).toFixed(1)}`)
          .join(' ') +
        ` L ${xPos(timeline.length - 1, timeline.length)} ${zeroY} Z`
      : '';

  const lastVal = timeline[timeline.length - 1]?.gd ?? 0;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Gold difference timeline">
      {/* Horizontal reference lines */}
      {[-maxAbs, -maxAbs / 2, 0, maxAbs / 2, maxAbs].map((tick) => {
        const y = yPos(tick);
        return (
          <g key={tick}>
            <line
              x1={PL}
              y1={y}
              x2={W - PR}
              y2={y}
              stroke={tick === 0 ? '#3B5170' : '#1A2536'}
              strokeWidth={tick === 0 ? 1.2 : 0.8}
              strokeDasharray={tick === 0 ? undefined : '3 3'}
            />
            <text
              x={PL - 6}
              y={y + 3.5}
              textAnchor="end"
              fill="#7C8FA6"
              fontSize="9.5"
              className="font-mono-num"
            >
              {tick === 0 ? '0' : `${tick > 0 ? '+' : ''}${(tick / 1000).toFixed(1)}k`}
            </text>
          </g>
        );
      })}

      {/* Main shaded area */}
      {!compareSides && areaPath && (
        <path
          d={areaPath}
          fill={lastVal >= 0 ? '#00AEEF' : '#E5484D'}
          fillOpacity="0.14"
        />
      )}

      {/* Optional side comparison lines */}
      {compareSides && blueTimeline && (
        <polyline
          points={makePoints(blueTimeline)}
          fill="none"
          stroke="#00AEEF"
          strokeWidth="2.1"
        />
      )}
      {compareSides && redTimeline && (
        <polyline
          points={makePoints(redTimeline)}
          fill="none"
          stroke="#E5484D"
          strokeWidth="2.1"
          strokeDasharray="4 2.5"
        />
      )}

      {/* Primary curve */}
      {!compareSides && mainPts && (
        <polyline
          points={mainPts}
          fill="none"
          stroke={lastVal >= 0 ? '#00AEEF' : '#E5484D'}
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Nodes & Value Callouts */}
      {timeline.map((pt, idx) => {
        const x = xPos(idx, timeline.length);
        const y = yPos(pt.gd);
        return (
          <g key={pt.min}>
            {!compareSides && (
              <>
                <circle
                  cx={x}
                  cy={y}
                  r="3.8"
                  fill={pt.gd >= 0 ? '#00AEEF' : '#E5484D'}
                  stroke="#0B1018"
                  strokeWidth="1.4"
                />
                <text
                  x={x}
                  y={pt.gd >= 0 ? y - 8 : y + 14}
                  textAnchor="middle"
                  fill={pt.gd >= 0 ? '#7DD3FC' : '#FDA4AF'}
                  fontSize="9.5"
                  fontWeight="600"
                  className="font-mono-num"
                >
                  {pt.gd >= 0 ? '+' : ''}
                  {Math.round(pt.gd)}
                </text>
              </>
            )}
            <text
              x={x}
              y={H - 8}
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="10"
              className="font-mono-num"
            >
              @{pt.min}m
            </text>
          </g>
        );
      })}
    </svg>
  );
};

export const FearlessCurveChart: React.FC<{
  globalSeries: FearlessGlobalPoint[];
  teamSeries?: { game_number: number; games: number; wins: number; winrate: number; unique_champions: number }[];
  teamName?: string;
}> = ({ globalSeries, teamSeries, teamName }) => {
  const W = 420;
  const H = 162;
  const PL = 38;
  const PR = 16;
  const PT = 16;
  const PB = 28;
  const innerW = W - PL - PR;
  const innerH = H - PT - PB;

  const teamMap = new Map((teamSeries || []).map((t) => [t.game_number, t]));
  const games = [1, 2, 3, 4, 5];
  const barGroupW = innerW / games.length;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Fearless Draft Games 1 to 5 chart">
      {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
        const y = PT + (1 - tick) * innerH;
        return (
          <g key={tick}>
            <line
              x1={PL}
              y1={y}
              x2={W - PR}
              y2={y}
              stroke={tick === 0.5 ? '#334864' : '#182334'}
              strokeWidth={tick === 0.5 ? 1.1 : 0.7}
            />
            <text x={PL - 5} y={y + 3} textAnchor="end" fill="#64748B" fontSize="9" className="font-mono-num">
              {Math.round(tick * 100)}%
            </text>
          </g>
        );
      })}

      {games.map((gnum, idx) => {
        const gGlobal = globalSeries.find((g) => g.game_number === gnum);
        const gTeam = teamMap.get(gnum);
        const cx = PL + idx * barGroupW + barGroupW / 2;

        const globalH = (gGlobal?.blue_winrate ?? 0) * innerH;
        const teamH = (gTeam?.winrate ?? 0) * innerH;

        return (
          <g key={gnum}>
            {/* Global Blue WR bar */}
            <rect
              x={cx - 19}
              y={PT + innerH - globalH}
              width={16}
              height={Math.max(globalH, 2)}
              rx="2.5"
              fill="#334E73"
            />
            {/* Team WR bar */}
            {gTeam && (
              <rect
                x={cx + 2}
                y={PT + innerH - teamH}
                width={16}
                height={Math.max(teamH, 2)}
                rx="2.5"
                fill="#00AEEF"
              />
            )}
            <text
              x={cx}
              y={H - 12}
              textAnchor="middle"
              fill="#CBD5E1"
              fontSize="10"
              fontWeight="600"
              className="font-mono-num"
            >
              G{gnum}
            </text>
            <text
              x={cx}
              y={H - 2}
              textAnchor="middle"
              fill="#64748B"
              fontSize="8.5"
              className="font-mono-num"
            >
              {gTeam ? `${gTeam.wins}/${gTeam.games}` : `${gGlobal?.unique_champions ?? 0}ch`}
            </text>
          </g>
        );
      })}
      {teamName && (
        <g>
          <rect x={PL + 2} y={3} width={8} height={8} rx="1.5" fill="#334E73" />
          <text x={PL + 14} y={10} fill="#94A3B8" fontSize="9">
            Global Blue WR (N=1,697)
          </text>
          <rect x={PL + 150} y={3} width={8} height={8} rx="1.5" fill="#00AEEF" />
          <text x={PL + 162} y={10} fill="#7DD3FC" fontSize="9">
            {teamName} WR
          </text>
        </g>
      )}
    </svg>
  );
};
