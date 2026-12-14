import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, FileCode2, FileText, Printer } from 'lucide-react';
import type {
  DraftModelData,
  GameDraftState,
  OverviewData,
  TeamScoutingProfile,
} from '../types/grid';
import {
  buildCoachBriefJson,
  buildCoachBriefMarkdown,
  triggerFileDownload,
} from '../lib/briefExporter';
import { collectPriorFearlessLocks, evaluateDraft } from '../lib/draftEngine';

interface CoachBriefModuleProps {
  overview: OverviewData;
  draftModel: DraftModelData;
  focusTeam: TeamScoutingProfile;
  cloud9Team: TeamScoutingProfile | null;
  selfScoutMode: boolean;
  activePatch: string;
  activeSide: 'all' | 'blue' | 'red';
  blueTeamId: string;
  redTeamId: string;
  seriesGames: GameDraftState[];
  activeGameIndex: number;
}

export const CoachBriefModule: React.FC<CoachBriefModuleProps> = ({
  overview,
  draftModel,
  focusTeam,
  cloud9Team,
  selfScoutMode,
  activePatch,
  activeSide,
  blueTeamId,
  redTeamId,
  seriesGames,
  activeGameIndex,
}) => {
  const [previewFormat, setPreviewFormat] = useState<'markdown' | 'json'>('markdown');
  const [copied, setCopied] = useState(false);

  const currentGame = seriesGames[activeGameIndex];
  const { all: priorLocks } = useMemo(
    () => collectPriorFearlessLocks(seriesGames, activeGameIndex),
    [seriesGames, activeGameIndex],
  );

  const draftEvaluation = useMemo(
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

  const payload = useMemo(
    () => ({
      generatedAt: new Date().toISOString(),
      mode: (selfScoutMode ? 'SELF_SCOUT' : 'OPPONENT_SCOUT') as 'SELF_SCOUT' | 'OPPONENT_SCOUT',
      focusTeam,
      cloud9Team,
      activePatch,
      activeSide,
      currentGameNumber: currentGame.gameNumber,
      draftState: currentGame,
      priorLockedChampions: Array.from(priorLocks),
      draftEvaluation,
      overview,
    }),
    [
      selfScoutMode,
      focusTeam,
      cloud9Team,
      activePatch,
      activeSide,
      currentGame,
      priorLocks,
      draftEvaluation,
      overview,
    ],
  );

  const markdown = useMemo(() => buildCoachBriefMarkdown(payload), [payload]);
  const jsonText = useMemo(() => buildCoachBriefJson(payload), [payload]);
  const slug = focusTeam.name.toLowerCase().replace(/[^a-z0-9]+/g, '_');

  const handleCopy = async () => {
    const content = previewFormat === 'markdown' ? markdown : jsonText;
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#1D293B] bg-[#101722] p-4 flex flex-wrap items-center justify-between gap-3 no-print">
        <div>
          <div className="text-[11px] font-mono-num uppercase tracking-wider text-sky-400">
            Module 3 · One-Click Pre-Match Coach Brief Exporter
          </div>
          <h2 className="text-base font-bold text-white">
            Cloud9 Kia Coaching Dossier — {focusTeam.name}
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Bundles current Fearless Draft Game {currentGame.gameNumber} board, Draft-to-Macro
            deltas, How-to-Win counter plan, and verified GRID match IDs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="export-markdown-btn"
            onClick={() =>
              triggerFileDownload(
                `cloud9_coach_brief_${slug}_G${currentGame.gameNumber}.md`,
                markdown,
                'text/markdown;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#00AEEF] text-[#05101A] font-semibold text-xs hover:bg-[#38BDF8] transition"
          >
            <Download className="w-3.5 h-3.5" />
            Export Markdown (.md)
          </button>

          <button
            type="button"
            data-testid="export-json-btn"
            onClick={() =>
              triggerFileDownload(
                `cloud9_coach_brief_${slug}_G${currentGame.gameNumber}.json`,
                jsonText,
                'application/json;charset=utf-8',
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-sky-500/50 bg-sky-500/10 text-sky-200 font-semibold text-xs hover:bg-sky-500/20 transition"
          >
            <FileCode2 className="w-3.5 h-3.5" />
            Export JSON (.json)
          </button>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#24344B] bg-[#0B111B] text-slate-200 text-xs font-medium hover:border-slate-500 transition"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy'}
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#24344B] bg-[#0B111B] text-slate-200 text-xs font-medium hover:border-slate-500 transition"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* Format Switcher + Live Preview */}
      <div className="rounded-xl border border-[#1D293B] bg-[#101722] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-[#1D293B] bg-[#0C121D] flex items-center justify-between no-print">
          <div className="inline-flex rounded-lg border border-[#1F2E43] bg-[#090E16] p-0.5 text-xs font-mono-num">
            <button
              type="button"
              onClick={() => setPreviewFormat('markdown')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded ${
                previewFormat === 'markdown'
                  ? 'bg-sky-500/20 text-sky-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Markdown Preview
            </button>
            <button
              type="button"
              onClick={() => setPreviewFormat('json')}
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded ${
                previewFormat === 'json'
                  ? 'bg-sky-500/20 text-sky-200 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <FileCode2 className="w-3.5 h-3.5" />
              Structured JSON
            </button>
          </div>
          <span className="text-[11px] font-mono-num text-slate-400">
            Zero-backend local generation · Verified {overview.dataset_meta.valid_games} GRID games
          </span>
        </div>

        <pre
          data-testid="coach-brief-preview"
          className="p-5 text-xs font-mono-num text-slate-200 overflow-x-auto whitespace-pre-wrap leading-relaxed max-h-[680px] overflow-y-auto"
        >
          {previewFormat === 'markdown' ? markdown : jsonText}
        </pre>
      </div>
    </div>
  );
};
