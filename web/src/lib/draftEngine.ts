import type { DraftModelData, GameDraftState, Role, Side } from '../types/grid';

function logit(prob: number): number {
  const clamped = Math.min(Math.max(prob, 0.02), 0.98);
  return Math.log(clamped / (1 - clamped));
}

function sigmoid(val: number): number {
  return 1 / (1 + Math.exp(-val));
}

export function bayesianWinrate(
  wins: number,
  games: number,
  priorWeight = 14,
  priorMean = 0.5,
): number {
  return (wins + priorWeight * priorMean) / (games + priorWeight);
}

export interface ActiveSynergy {
  side: Side;
  pair: [string, string];
  wins: number;
  games: number;
  winrate: number;
  impactPp: number;
  refs: string[];
}

export interface ActiveCounter {
  blue: string;
  red: string;
  blueWins: number;
  games: number;
  winrate: number;
  impactPp: number;
  refs: string[];
}

export interface DraftEvaluation {
  blueWinProb: number;
  redWinProb: number;
  componentsPp: {
    sideBaseline: number;
    championMeta: number;
    teamComfort: number;
    pairSynergy: number;
    matchupCounters: number;
    fearlessPressure: number;
  };
  activeSynergies: ActiveSynergy[];
  activeCounters: ActiveCounter[];
  blueLockedSignatures: string[];
  redLockedSignatures: string[];
}

export interface RecommendedAction {
  champion: string;
  primaryRole: Role;
  deltaPp: number;
  projectedWinProb: number;
  wins: number;
  games: number;
  reason: string;
  sampleLabel: string;
  refs: string[];
}

export function collectPriorFearlessLocks(
  seriesGames: GameDraftState[],
  currentGameIndex: number,
): { all: Set<string>; byGame: { gameNumber: number; champions: string[] }[] } {
  const all = new Set<string>();
  const byGame: { gameNumber: number; champions: string[] }[] = [];
  for (let i = 0; i < currentGameIndex; i += 1) {
    const g = seriesGames[i];
    if (!g) continue;
    const picks = [...g.bluePicks, ...g.redPicks].filter((c): c is string => Boolean(c));
    picks.forEach((c) => all.add(c));
    if (picks.length > 0) {
      byGame.push({ gameNumber: g.gameNumber, champions: picks });
    }
  }
  return { all, byGame };
}

export function evaluateDraft(
  bluePicksRaw: (string | null)[],
  redPicksRaw: (string | null)[],
  blueTeamId: string,
  redTeamId: string,
  priorLocks: Set<string>,
  model: DraftModelData,
): DraftEvaluation {
  const bluePicks = bluePicksRaw.filter((c): c is string => Boolean(c));
  const redPicks = redPicksRaw.filter((c): c is string => Boolean(c));

  const baseLogit = logit(model.blue_side_winrate || 0.52);

  // 1. Champion baseline meta strength
  let champLogit = 0;
  for (const c of bluePicks) {
    const stat = model.champions[c];
    if (stat && stat.games > 0) {
      champLogit += logit(bayesianWinrate(stat.wins, stat.games, 16)) * 0.55;
    }
  }
  for (const c of redPicks) {
    const stat = model.champions[c];
    if (stat && stat.games > 0) {
      champLogit -= logit(bayesianWinrate(stat.wins, stat.games, 16)) * 0.55;
    }
  }

  // 2. Team comfort / proficiency
  let comfortLogit = 0;
  const blueTeam = model.teams[blueTeamId];
  const redTeam = model.teams[redTeamId];
  for (const c of bluePicks) {
    const entry = blueTeam?.champion_pool_map[c];
    if (entry && entry.games > 0) {
      comfortLogit += logit(bayesianWinrate(entry.wins, entry.games, 6)) * 0.45;
    }
  }
  for (const c of redPicks) {
    const entry = redTeam?.champion_pool_map[c];
    if (entry && entry.games > 0) {
      comfortLogit -= logit(bayesianWinrate(entry.wins, entry.games, 6)) * 0.45;
    }
  }

  // 3. Within-team pair synergies
  let synergyLogit = 0;
  const activeSynergies: ActiveSynergy[] = [];
  const scale = 25;

  const evalPairs = (side: Side, picks: string[], sign: number) => {
    for (let i = 0; i < picks.length; i += 1) {
      for (let j = i + 1; j < picks.length; j += 1) {
        const [a, b] = [picks[i], picks[j]].sort();
        const entry = model.synergies[`${a}||${b}`];
        if (entry && entry.games >= 4) {
          const wr = bayesianWinrate(entry.wins, entry.games, 10);
          const delta = logit(wr) * 0.22;
          synergyLogit += sign * delta;
          activeSynergies.push({
            side,
            pair: [a, b],
            wins: entry.wins,
            games: entry.games,
            winrate: entry.wins / entry.games,
            impactPp: Number((sign * delta * scale).toFixed(2)),
            refs: entry.refs || [],
          });
        }
      }
    }
  };
  evalPairs('blue', bluePicks, 1);
  evalPairs('red', redPicks, -1);

  // 4. Cross-team counter matchups
  let counterLogit = 0;
  const activeCounters: ActiveCounter[] = [];
  for (const bc of bluePicks) {
    for (const rc of redPicks) {
      const entry = model.counters[`${bc}>>${rc}`];
      if (entry && entry.games >= 4) {
        const wr = bayesianWinrate(entry.wins, entry.games, 10);
        const delta = logit(wr) * 0.16;
        counterLogit += delta;
        activeCounters.push({
          blue: bc,
          red: rc,
          blueWins: entry.wins,
          games: entry.games,
          winrate: entry.wins / entry.games,
          impactPp: Number((delta * scale).toFixed(2)),
          refs: entry.refs || [],
        });
      }
    }
  }

  // 5. Fearless pool pressure
  const blueSigs = (blueTeam?.top_signature_champions || []).slice(0, 10);
  const redSigs = (redTeam?.top_signature_champions || []).slice(0, 10);
  const blueLockedSignatures = blueSigs.filter((c) => priorLocks.has(c));
  const redLockedSignatures = redSigs.filter((c) => priorLocks.has(c));
  const fearlessLogit = (redLockedSignatures.length - blueLockedSignatures.length) * 0.055;

  const totalLogit =
    baseLogit + champLogit + comfortLogit + synergyLogit + counterLogit + fearlessLogit;
  const blueWinProb = Number(Math.min(Math.max(sigmoid(totalLogit), 0.15), 0.85).toFixed(4));

  activeSynergies.sort((a, b) => Math.abs(b.impactPp) - Math.abs(a.impactPp));
  activeCounters.sort((a, b) => Math.abs(b.impactPp) - Math.abs(a.impactPp));

  return {
    blueWinProb,
    redWinProb: Number((1 - blueWinProb).toFixed(4)),
    componentsPp: {
      sideBaseline: Number((baseLogit * scale).toFixed(2)),
      championMeta: Number((champLogit * scale).toFixed(2)),
      teamComfort: Number((comfortLogit * scale).toFixed(2)),
      pairSynergy: Number((synergyLogit * scale).toFixed(2)),
      matchupCounters: Number((counterLogit * scale).toFixed(2)),
      fearlessPressure: Number((fearlessLogit * scale).toFixed(2)),
    },
    activeSynergies,
    activeCounters,
    blueLockedSignatures,
    redLockedSignatures,
  };
}

export function recommendNextPicks(
  sideToPick: Side,
  bluePicksRaw: (string | null)[],
  redPicksRaw: (string | null)[],
  bansRaw: (string | null)[],
  priorLocks: Set<string>,
  blueTeamId: string,
  redTeamId: string,
  model: DraftModelData,
  roleFilter: Role | 'ALL' = 'ALL',
  limit = 5,
): RecommendedAction[] {
  const bluePicks = bluePicksRaw.filter((c): c is string => Boolean(c));
  const redPicks = redPicksRaw.filter((c): c is string => Boolean(c));
  const bans = new Set(bansRaw.filter((c): c is string => Boolean(c)));
  const unavailable = new Set([...bluePicks, ...redPicks, ...bans, ...priorLocks]);

  const baseline = evaluateDraft(bluePicks, redPicks, blueTeamId, redTeamId, priorLocks, model);
  const myTeam = model.teams[sideToPick === 'blue' ? blueTeamId : redTeamId];
  const oppPicks = sideToPick === 'blue' ? redPicks : bluePicks;
  const allyPicks = sideToPick === 'blue' ? bluePicks : redPicks;

  const scored: RecommendedAction[] = [];

  for (const [name, stat] of Object.entries(model.champions)) {
    if (unavailable.has(name) || stat.games < 6) continue;
    if (roleFilter !== 'ALL' && stat.primary_role !== roleFilter) continue;

    const nextBlue = sideToPick === 'blue' ? [...bluePicks, name] : bluePicks;
    const nextRed = sideToPick === 'red' ? [...redPicks, name] : redPicks;
    const ev = evaluateDraft(nextBlue, nextRed, blueTeamId, redTeamId, priorLocks, model);
    const projected = sideToPick === 'blue' ? ev.blueWinProb : ev.redWinProb;
    const baseSide = sideToPick === 'blue' ? baseline.blueWinProb : baseline.redWinProb;
    const deltaPp = Number(((projected - baseSide) * 100).toFixed(2));

    // Identify strongest concrete data reason
    let reason = `Global ${(stat.winrate * 100).toFixed(1)}% WR, avg GD@14 ${stat.avg_gd14 >= 0 ? '+' : ''}${Math.round(stat.avg_gd14)}g`;
    let sampleLabel = `${stat.wins}/${stat.games} games`;
    let refs: string[] = stat.provenance.slice(0, 3).map((p) => `${p.series_id}#G${p.game_number}`);

    // Check direct counter vs enemy picks
    for (const enemy of oppPicks) {
      const cEntry = model.counters[`${name}>>${enemy}`];
      if (cEntry && cEntry.games >= 4 && cEntry.wins / cEntry.games >= 0.58) {
        reason = `Counters ${enemy} (${((cEntry.wins / cEntry.games) * 100).toFixed(0)}% WR)`;
        sampleLabel = `${cEntry.wins}/${cEntry.games} H2H`;
        refs = cEntry.refs || refs;
        break;
      }
    }

    // Check team comfort signature
    const comfort = myTeam?.champion_pool_map[name];
    if (comfort && comfort.games >= 4 && comfort.winrate >= 0.62) {
      reason = `${myTeam.name} comfort (${(comfort.winrate * 100).toFixed(0)}% WR, ${comfort.avg_gd14 >= 0 ? '+' : ''}${Math.round(comfort.avg_gd14)}g @14m)`;
      sampleLabel = `${comfort.wins}/${comfort.games} team`;
    } else if (allyPicks.length > 0) {
      for (const ally of allyPicks) {
        const [a, b] = [name, ally].sort();
        const sEntry = model.synergies[`${a}||${b}`];
        if (sEntry && sEntry.games >= 5 && sEntry.wins / sEntry.games >= 0.62) {
          reason = `Synergizes w/ ${ally} (${((sEntry.wins / sEntry.games) * 100).toFixed(0)}% WR)`;
          sampleLabel = `${sEntry.wins}/${sEntry.games} duo`;
          refs = sEntry.refs || refs;
          break;
        }
      }
    }

    scored.push({
      champion: name,
      primaryRole: stat.primary_role,
      deltaPp,
      projectedWinProb: projected,
      wins: stat.wins,
      games: stat.games,
      reason,
      sampleLabel,
      refs,
    });
  }

  scored.sort((a, b) => b.deltaPp - a.deltaPp || b.games - a.games);
  return scored.slice(0, limit);
}

export function recommendPriorityBans(
  opponentTeamId: string,
  unavailable: Set<string>,
  model: DraftModelData,
  limit = 4,
): {
  champion: string;
  role: Role;
  teamGames: number;
  teamWins: number;
  teamWr: number;
  gd14: number;
  reason: string;
}[] {
  const opp = model.teams[opponentTeamId];
  if (!opp) return [];
  const entries = Object.entries(opp.champion_pool_map)
    .filter(([name, s]) => !unavailable.has(name) && s.games >= 3)
    .map(([name, s]) => {
      const champMeta = model.champions[name];
      const isBanMagnet = opp.most_banned_against.includes(name);
      const score = s.winrate * 60 + Math.min(s.games, 20) * 1.8 + (isBanMagnet ? 12 : 0) + s.avg_gd14 / 120;
      return {
        champion: name,
        role: (champMeta?.primary_role || 'MID') as Role,
        teamGames: s.games,
        teamWins: s.wins,
        teamWr: s.winrate,
        gd14: s.avg_gd14,
        score,
        reason: isBanMagnet
          ? `Respect-ban magnet & ${(s.winrate * 100).toFixed(0)}% WR (${s.wins}/${s.games})`
          : `Signature ${s.wins}/${s.games} (${s.avg_gd14 >= 0 ? '+' : ''}${Math.round(s.avg_gd14)}g @14m)`,
      };
    });

  entries.sort((a, b) => b.score - a.score);
  return entries.slice(0, limit);
}

export function formatClock(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return '—';
  const s = Math.round(seconds);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}
