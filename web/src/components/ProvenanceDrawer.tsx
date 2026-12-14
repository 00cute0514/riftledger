import React from 'react';
import { X, ShieldCheck, Hash } from 'lucide-react';
import type { ProvenanceDrawerPayload } from '../types/grid';

export const ProvenanceDrawer: React.FC<{
  payload: ProvenanceDrawerPayload | null;
  onClose: () => void;
}> = ({ payload, onClose }) => {
  if (!payload) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Match provenance verification"
    >
      <div
        className="w-full max-w-lg bg-[#0D1420] border-l border-[#22324A] h-full flex flex-col shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-[#1D293B] flex items-start justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-mono-num uppercase tracking-wider text-emerald-400 mb-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Verified GRID Match Provenance · {payload.sampleLabel}
            </div>
            <h3 className="text-base font-semibold text-slate-100 leading-snug">
              {payload.title}
            </h3>
            <p className="text-xs text-slate-400 mt-0.5">{payload.subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg border border-slate-700/80 text-slate-400 hover:text-white hover:border-slate-500 transition"
            aria-label="Close provenance drawer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex-1 space-y-3">
          {payload.matches.length > 0 ? (
            payload.matches.map((m, idx) => (
              <div
                key={`${m.series_id}-${m.game_number}-${idx}`}
                className="rounded-lg border border-[#1E2C40] bg-[#111A28] p-3.5 flex flex-col gap-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-2 font-mono-num text-xs text-sky-300 font-semibold">
                    <Hash className="w-3.5 h-3.5 text-sky-500" />
                    Series {m.series_id} · Game {m.game_number}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded text-[11px] font-mono-num font-bold ${
                      m.won
                        ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                        : 'bg-rose-500/15 text-rose-300 border border-rose-500/40'
                    }`}
                  >
                    {m.won ? 'WIN' : 'LOSS'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs">
                  <div className="text-slate-400">
                    Opponent: <span className="text-slate-200 font-medium">{m.opponent}</span>
                  </div>
                  <div className="text-slate-400">
                    Side:{' '}
                    <span
                      className={`font-mono-num font-semibold uppercase ${
                        m.side === 'blue' ? 'text-sky-300' : 'text-rose-300'
                      }`}
                    >
                      {m.side}
                    </span>
                  </div>
                  <div className="text-slate-400">
                    Event: <span className="text-slate-200">{m.event || 'Pro Official'}</span>
                  </div>
                  <div className="text-slate-400">
                    Patch: <span className="font-mono-num text-slate-200">{m.patch || '—'}</span>
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-800/80 flex items-center justify-between text-[11px] font-mono-num">
                  <span className="text-slate-400">
                    Feed file: <code className="text-slate-300">lol/events_{m.series_id}_grid.jsonl.zst</code>
                  </span>
                  <span
                    className={
                      m.gd14 != null && m.gd14 >= 0 ? 'text-emerald-300' : 'text-rose-300'
                    }
                  >
                    GD@14 {m.gd14 != null ? `${m.gd14 >= 0 ? '+' : ''}${m.gd14}g` : 'N/A'}
                  </span>
                </div>
              </div>
            ))
          ) : payload.refs && payload.refs.length > 0 ? (
            <div className="space-y-2">
              <div className="text-xs text-slate-400">
                Sample GRID match feeds backing this pairwise statistic:
              </div>
              {payload.refs.map((ref) => {
                const [sid, gamePart] = ref.split('#');
                return (
                  <div
                    key={ref}
                    className="rounded-lg border border-[#1E2C40] bg-[#111A28] px-3.5 py-2.5 font-mono-num text-xs flex items-center justify-between"
                  >
                    <span className="text-sky-300 font-semibold">
                      Series {sid} · {gamePart || 'G1'}
                    </span>
                    <span className="text-slate-400">lol/events_{sid}_grid.jsonl.zst</span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-xs text-slate-400">No individual match references attached.</div>
          )}
        </div>
      </div>
    </div>
  );
};
