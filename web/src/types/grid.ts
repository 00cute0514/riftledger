export type Role = 'TOP' | 'JGL' | 'MID' | 'BOT' | 'SUP';
export type Side = 'blue' | 'red';

export interface HygieneStats {
  total_series_files: number;
  sessions_seen: number;
  valid_sessions: number;
  invalid_sessions_skipped: number;
  dual_session_series_handled: number;
  rolled_back_games: number;
  unfinished_games_skipped: number;
}

export interface DatasetMeta {
  source: string;
  total_series_files: number;
  valid_series_with_games: number;
  valid_games: number;
  teams_count: number;
  champions_count: number;
  tournaments_count: number;
  blue_wins: number;
  blue_side_winrate: number;
  date_min: string;
  date_max: string;
  patches: { patch: string; games: number }[];
  events: { event: string; games: number }[];
  hygiene: HygieneStats;
}

export interface FearlessGlobalPoint {
  game_number: number;
  games: number;
  blue_winrate: number;
  unique_champions: number;
  avg_duration_sec: number;
  top_picks: { champion: string; picks: number }[];
}

export interface TeamIndexEntry {
  team_id: string;
  name: string;
  region: string;
  is_cloud9: boolean;
  games: number;
  wins: number;
  winrate: number;
  series_count: number;
  patches: string[];
}

export interface Bo5PresetGame {
  game_number: number;
  patch: string;
  blue_team_id: string;
  blue_team_name: string;
  red_team_id: string;
  red_team_name: string;
  winner_side: Side;
  duration_sec: number;
  blue_bans: string[];
  red_bans: string[];
  blue_picks: string[];
  red_picks: string[];
}

export interface Bo5Preset {
  series_id: string;
  label: string;
  event: string;
  stage: string;
  date: string;
  patch: string;
  team_ids: string[];
  has_cloud9: boolean;
  games_count: number;
  games: Bo5PresetGame[];
}

export interface OverviewData {
  dataset_meta: DatasetMeta;
  fearless_global: FearlessGlobalPoint[];
  teams_index: TeamIndexEntry[];
  bo5_presets: Bo5Preset[];
}

export interface ChampionMeta {
  name: string;
  games: number;
  wins: number;
  bans: number;
  winrate: number;
  presence_rate: number;
  primary_role: Role;
  roles: Record<string, number>;
  avg_gd14: number;
  first_voidgrub_rate: number;
  first_dragon_rate: number;
  provenance: {
    series_id: string;
    game_number: number;
    team: string;
    player: string;
    role: string;
    patch: string;
    won: boolean;
  }[];
}

export interface PairStat {
  wins: number;
  games: number;
  refs: string[];
}

export interface TeamDraftMeta {
  team_id: string;
  name: string;
  games: number;
  wins: number;
  winrate: number;
  champion_pool_map: Record<
    string,
    { games: number; wins: number; winrate: number; avg_gd14: number }
  >;
  top_signature_champions: string[];
  most_banned_against: string[];
}

export interface DraftModelData {
  blue_side_winrate: number;
  total_games: number;
  champions: Record<string, ChampionMeta>;
  synergies: Record<string, PairStat>;
  counters: Record<string, PairStat>;
  teams: Record<string, TeamDraftMeta>;
}

export interface JunglePathPoint {
  sec: number;
  x: number;
  y: number;
  n: number;
}

export interface EarlyKillPoint {
  x: number;
  y: number;
  sec: number;
  side: Side;
  first_blood: boolean;
  series_id: string;
  game_number: number;
  opponent: string;
  won: boolean;
}

export interface TeamSliceMetrics {
  games: number;
  wins: number;
  winrate: number;
  avg_duration_sec: number;
  avg_kills: number;
  avg_deaths: number;
  first_blood_rate: number;
  first_tower_rate: number;
  first_dragon_rate: number;
  first_voidgrub_rate: number;
  first_herald_rate: number;
  first_baron_rate: number;
  first_atakhan_rate: number;
  avg_voidgrubs: number;
  voidgrub_3plus_rate: number;
  voidgrub_3plus_games: number;
  voidgrub_3plus_wins: number;
  first_dragon_games: number;
  first_dragon_wins: number;
  avg_first_scuttle_sec: number | null;
  top_scuttle_count: number;
  bot_scuttle_count: number;
  scuttle_sample: number;
  top_scuttle_rate: number;
  top_start_count: number;
  bot_start_count: number;
  start_sample: number;
  top_start_rate: number;
  avg_first_voidgrub_sec: number | null;
  avg_first_dragon_sec: number | null;
  avg_first_herald_sec: number | null;
  avg_first_baron_sec: number | null;
  avg_baron_power_play: number | null;
  plates_avg: { top: number; mid: number; bot: number };
  gold_timeline: { min: number; gd: number; n: number }[];
  jungle_path_blue: JunglePathPoint[];
  jungle_path_red: JunglePathPoint[];
  early_kill_points: EarlyKillPoint[];
}

export interface ProvenanceMatch {
  series_id: string;
  game_number: number;
  event: string;
  patch: string;
  opponent: string;
  side: string;
  won: boolean;
  gd14: number | null;
}

export interface DraftToMacroEntry {
  champion: string;
  role: Role;
  games: number;
  total_team_games: number;
  wins: number;
  winrate: number;
  gd14: number;
  baseline_gd14: number;
  gd14_delta: number;
  voidgrub_rate: number;
  baseline_voidgrub_rate: number;
  voidgrub_delta: number;
  first_dragon_rate: number;
  baseline_first_dragon_rate: number;
  dragon_delta: number;
  top_scuttle_rate: number;
  baseline_top_scuttle_rate: number;
  provenance: ProvenanceMatch[];
}

export interface HowToWinInsight {
  id: string;
  category: string;
  priority: 'HIGH' | 'MEDIUM' | 'LOW';
  headline: string;
  detail: string;
  sample_n: number;
  sample_total: number;
  provenance: ProvenanceMatch[];
}

export interface PlayerProfile {
  player_id: string;
  name: string;
  primary_role: Role;
  games: number;
  wins: number;
  winrate: number;
  kda: number;
  avg_dpm: number;
  avg_vision: number;
  avg_kp: number;
  champions: {
    champion: string;
    games: number;
    wins: number;
    winrate: number;
    kda: number;
    avg_gd14: number;
    refs: string[];
  }[];
}

export interface TargetBanEntry {
  champion: string;
  bans: number;
  rate: number;
  games_played_when_open: number;
  wins_when_open: number;
}

export interface RecentMatchEntry {
  series_id: string;
  game_number: number;
  date: string;
  event: string;
  stage: string;
  patch: string;
  side: Side;
  opponent_id: string;
  opponent_name: string;
  won: boolean;
  duration_sec: number;
  kills: number;
  deaths: number;
  gd14: number | null;
  voidgrubs: number;
  dragons: number;
  picks: string[];
  bans: string[];
}

export interface TeamScoutingProfile {
  team_id: string;
  name: string;
  region: string;
  is_cloud9: boolean;
  series_count: number;
  events: string[];
  patches: string[];
  summary: {
    all: TeamSliceMetrics;
    blue: TeamSliceMetrics;
    red: TeamSliceMetrics;
  };
  by_patch: Record<string, TeamSliceMetrics>;
  fearless_by_game: {
    game_number: number;
    games: number;
    wins: number;
    winrate: number;
    unique_champions: number;
  }[];
  players: PlayerProfile[];
  target_bans_against: TargetBanEntry[];
  own_top_bans: { champion: string; bans: number; rate: number }[];
  draft_to_macro: DraftToMacroEntry[];
  how_to_win: HowToWinInsight[];
  recent_matches: RecentMatchEntry[];
}

export interface GameDraftState {
  gameNumber: number;
  blueBans: (string | null)[];
  redBans: (string | null)[];
  bluePicks: (string | null)[];
  redPicks: (string | null)[];
}

export interface ProvenanceDrawerPayload {
  title: string;
  subtitle: string;
  sampleLabel: string;
  matches: ProvenanceMatch[];
  refs?: string[];
}
