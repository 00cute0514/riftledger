import React from 'react';
import type { Role } from '../types/grid';

const ROLE_STYLES: Record<
  Role,
  { ring: string; bg: string; text: string; accent: string; label: string }
> = {
  TOP: {
    ring: 'border-amber-400/50',
    bg: 'bg-amber-500/12',
    text: 'text-amber-300',
    accent: '#F59E0B',
    label: 'TOP',
  },
  JGL: {
    ring: 'border-emerald-400/50',
    bg: 'bg-emerald-500/12',
    text: 'text-emerald-300',
    accent: '#10B981',
    label: 'JGL',
  },
  MID: {
    ring: 'border-sky-400/50',
    bg: 'bg-sky-500/12',
    text: 'text-sky-300',
    accent: '#00AEEF',
    label: 'MID',
  },
  BOT: {
    ring: 'border-rose-400/50',
    bg: 'bg-rose-500/12',
    text: 'text-rose-300',
    accent: '#F43F5E',
    label: 'BOT',
  },
  SUP: {
    ring: 'border-teal-300/50',
    bg: 'bg-teal-400/12',
    text: 'text-teal-200',
    accent: '#2DD4BF',
    label: 'SUP',
  },
};

export function RoleGlyph({
  role,
  size = 14,
  className = '',
}: {
  role: Role;
  size?: number;
  className?: string;
}) {
  const color = ROLE_STYLES[role]?.accent ?? '#94A3B8';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      {role === 'TOP' && (
        <>
          <path d="M2.5 2.5H11V5H5V11H2.5V2.5Z" fill={color} />
          <path d="M6.5 6.5H13.5V13.5H6.5V6.5Z" stroke={color} strokeOpacity="0.4" strokeWidth="1.2" />
        </>
      )}
      {role === 'JGL' && (
        <>
          <path d="M8 1.8L10.3 6.2L14.2 8L10.3 9.8L8 14.2L5.7 9.8L1.8 8L5.7 6.2L8 1.8Z" stroke={color} strokeWidth="1.4" fill={color} fillOpacity="0.22" />
          <circle cx="8" cy="8" r="1.7" fill={color} />
        </>
      )}
      {role === 'MID' && (
        <>
          <path d="M2.5 13.5L13.5 2.5" stroke={color} strokeWidth="2.1" strokeLinecap="round" />
          <path d="M2.5 6.5V2.5H6.5" stroke={color} strokeOpacity="0.4" strokeWidth="1.3" />
          <path d="M9.5 13.5H13.5V9.5" stroke={color} strokeOpacity="0.4" strokeWidth="1.3" />
        </>
      )}
      {role === 'BOT' && (
        <>
          <path d="M13.5 13.5H5V11H11V5H13.5V13.5Z" fill={color} />
          <path d="M2.5 2.5H9.5V9.5H2.5V2.5Z" stroke={color} strokeOpacity="0.4" strokeWidth="1.2" />
        </>
      )}
      {role === 'SUP' && (
        <>
          <path d="M8 2L13 4.2V8.2C13 11.2 10.8 13.1 8 14.2C5.2 13.1 3 11.2 3 8.2V4.2L8 2Z" stroke={color} strokeWidth="1.4" fill={color} fillOpacity="0.18" />
          <path d="M8 5.2V10.8M5.2 8H10.8" stroke={color} strokeWidth="1.4" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

export function champMonogram(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9 ]/g, '').trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase() || '??';
}

export const ChampionAvatar: React.FC<{
  name: string;
  role?: Role;
  size?: 'xs' | 'sm' | 'md';
  locked?: boolean;
}> = ({ name, role = 'MID', size = 'sm', locked = false }) => {
  const st = ROLE_STYLES[role] ?? ROLE_STYLES.MID;
  const dims =
    size === 'xs'
      ? 'w-6 h-6 text-[10px]'
      : size === 'md'
        ? 'w-9 h-9 text-xs'
        : 'w-7 h-7 text-[11px]';

  return (
    <div
      className={`relative shrink-0 rounded-md border flex items-center justify-center font-mono-num font-bold tracking-tight ${dims} ${
        locked
          ? 'border-slate-700 bg-slate-900/90 text-slate-500'
          : `${st.ring} ${st.bg} ${st.text}`
      }`}
      title={`${name} (${role})`}
    >
      <span>{champMonogram(name)}</span>
    </div>
  );
};

export const RolePill: React.FC<{ role: Role }> = ({ role }) => {
  const st = ROLE_STYLES[role] ?? ROLE_STYLES.MID;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono-num font-semibold border ${st.ring} ${st.bg} ${st.text}`}
    >
      <RoleGlyph role={role} size={11} />
      {st.label}
    </span>
  );
};
