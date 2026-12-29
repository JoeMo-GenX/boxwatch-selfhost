'use client';

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authGet, authDelete } from '@/lib/auth';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';

const API_URL = API_BASE;

type Check = {
  id: number;
  name: string;
  slug: string;
  server_id: number | null;
  server_hostname: string | null;
  interval_seconds: number;
  grace_seconds: number;
  status: 'new' | 'up' | 'grace' | 'down' | 'failing' | 'running_long';
  enabled: 0 | 1;
  last_ping_at: string | null;
  last_duration_seconds: number | null;
};

type ListResponse = {
  checks: Check[];
  plan_limit: number | null;
  current_count: number;
  plan: string;
};

function StatusBadge({ status, enabled }: { status: Check['status']; enabled: 0 | 1 }) {
  if (enabled === 0) {
    return <span className="inline-block px-2 py-0.5 text-xs rounded bg-slate-700 text-slate-300 italic">Paused</span>;
  }
  const config: Record<Check['status'], { label: string; cls: string }> = {
    new:          { label: 'New',      cls: 'bg-slate-700 text-slate-300' },
    up:           { label: 'Up',       cls: 'bg-emerald-900/60 text-emerald-300 border border-emerald-700/50' },
    grace:        { label: 'Grace',    cls: 'bg-amber-900/60 text-amber-300 border border-amber-700/50' },
    down:         { label: 'Down',     cls: 'bg-red-900/60 text-red-300 border border-red-700/50' },
    failing:      { label: 'Failing',  cls: 'bg-red-900/60 text-red-300 border border-red-700/50' },
    running_long: { label: 'Long run', cls: 'bg-orange-900/60 text-orange-300 border border-orange-700/50' },
  };
  const c = config[status];
  return <span className={`inline-block px-2 py-0.5 text-xs rounded ${c.cls}`}>{c.label}</span>;
}

function formatInterval(s: number) {
  if (s % 86400 === 0) return `${s / 86400}d`;
  if (s % 3600 === 0) return `${s / 3600}h`;
  if (s % 60 === 0) return `${s / 60}min`;
  return `${s}s`;
}

function timeAgo(iso: string | null) {
  if (!iso) return '—';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (diffMs < 60_000) return `${Math.floor(diffMs / 1000)}s ago`;
  if (diffMs < 3_600_000) return `${Math.floor(diffMs / 60_000)}m ago`;
  if (diffMs < 86_400_000) return `${Math.floor(diffMs / 3_600_000)}h ago`;
  return `${Math.floor(diffMs / 86_400_000)}d ago`;
}

export default function ChecksPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function load() {
    try {
      const res = await authGet(`${API_URL}/cron-checks`);
      setData(res);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to load';
      setError(message);
    }
  }

  useEffect(() => { load(); }, []);

  async function handleDelete(id: number) {
    if (!confirm('Delete this check? Ping history is also removed.')) return;
    await authDelete(`${API_URL}/cron-checks/${id}`);
    load();
  }

  if (error) return <div className="text-red-400 p-4">{error}</div>;
  if (!data) return <div className="p-4 text-slate-400">Loading…</div>;

  const overCap = data.plan_limit !== null && data.current_count > data.plan_limit;

  return (
    <div className="p-4 space-y-4 text-slate-200">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-slate-200">Cron Checks</h1>
        <div className="flex items-center gap-3">
          <span className="text-sm text-slate-400">
            {data.current_count} / {data.plan_limit ?? '∞'}
          </span>
          <Link href="/dashboard/checks/new">
            <Button>New Check</Button>
          </Link>
        </div>
      </div>

      {overCap && (
        <div className="bg-amber-900/60 border border-amber-800/50 rounded-xl p-3 text-sm text-amber-200">
          You have {data.current_count} checks but your current plan allows {data.plan_limit}.
          Existing checks continue to work — upgrade or delete checks to add new ones.
        </div>
      )}

      {data.checks.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-8 text-center">
          <p className="mb-3 text-slate-400">No cron checks yet.</p>
          <Link href="/dashboard/checks/new">
            <Button>Create your first check</Button>
          </Link>
        </div>
      ) : (
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left">
              <tr className="border-b border-slate-700">
                <th className="p-3 text-slate-400 font-medium">Name</th>
                <th className="p-3 text-slate-400 font-medium">Status</th>
                <th className="p-3 text-slate-400 font-medium">Schedule</th>
                <th className="p-3 text-slate-400 font-medium">Last ping</th>
                <th className="p-3 text-slate-400 font-medium">Last duration</th>
                <th className="p-3"></th>
              </tr>
            </thead>
            <tbody>
              {data.checks.map((c) => (
                <tr key={c.id} className="border-t border-slate-800 hover:bg-slate-800/30 transition-colors">
                  <td className="p-3">
                    <Link href={`/dashboard/checks/${c.id}`} className="font-medium text-cyan-400 hover:text-cyan-300">
                      {c.name}
                    </Link>
                    {c.server_hostname && (
                      <div className="text-xs text-slate-400">on {c.server_hostname}</div>
                    )}
                  </td>
                  <td className="p-3"><StatusBadge status={c.status} enabled={c.enabled} /></td>
                  <td className="p-3 text-slate-300">every {formatInterval(c.interval_seconds)} ± {formatInterval(c.grace_seconds)}</td>
                  <td className="p-3 text-slate-300">{timeAgo(c.last_ping_at)}</td>
                  <td className="p-3 text-slate-300">{c.last_duration_seconds != null ? `${c.last_duration_seconds}s` : '—'}</td>
                  <td className="p-3 text-right">
                    <button onClick={() => handleDelete(c.id)} className="text-red-400 hover:text-red-300 text-xs transition-colors">Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
