'use client';

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { authGet } from '@/lib/auth';

const API_URL = API_BASE;

type Check = {
  id: number;
  name: string;
  check_type: 'http' | 'tcp' | 'tls_expiry';
  target: string;
  enabled: number;
  last_status: 'pending' | 'up' | 'degraded' | 'down';
  alerted_state: string | null;
  alerted_cert_expiring: number;
  last_cert_days_left: number | null;
  probe_count: number;
  probe_servers: { id: number; hostname: string }[];
};

type ListResponse = {
  checks: Check[];
  plan_limit: number | null;
  current_count: number;
  plan: string;
};

function StatusBadge({ check }: { check: Check }) {
  const status = check.enabled === 0 ? 'paused' : check.last_status;
  const config: Record<string, { label: string; cls: string }> = {
    pending: { label: 'Pending', cls: 'bg-slate-700/60 text-slate-300 border border-slate-600/50' },
    up: { label: 'Up', cls: 'bg-emerald-900/60 text-emerald-300 border border-emerald-700/50' },
    degraded: { label: 'Degraded', cls: 'bg-amber-900/60 text-amber-300 border border-amber-700/50' },
    down: { label: 'Down', cls: 'bg-red-900/60 text-red-300 border border-red-700/50' },
    paused: { label: 'Paused', cls: 'bg-slate-700/60 text-slate-400 italic border border-slate-600/50' },
  };
  const c = config[status] || config.pending;
  return <span className={`inline-block px-2 py-0.5 text-xs rounded ${c.cls}`}>{c.label}</span>;
}

function CertExpiringBadge({ days }: { days: number }) {
  return (
    <span className="inline-block px-2 py-0.5 text-xs rounded bg-orange-900/60 text-orange-300 border border-orange-700/50">
      Cert {days < 0 ? 'expired' : `${days}d`}
    </span>
  );
}

export default function UptimeListPage() {
  const [data, setData] = useState<ListResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function fetchData() {
    try {
      const res = await authGet(`${API_URL}/uptime-checks`);
      setData(res);
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : 'Failed to load';
      setErr(message);
    }
  }

  useEffect(() => { fetchData(); }, []);

  if (err) return <div className="p-6 text-red-400">{err}</div>;
  if (!data) return <div className="p-6 text-slate-400">Loading…</div>;

  const overCap = data.plan_limit !== null && data.current_count > data.plan_limit;

  return (
    <div className="p-6 max-w-6xl mx-auto text-slate-200">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold">Uptime Checks</h1>
          <p className="text-sm text-slate-400">
            {data.current_count} / {data.plan_limit ?? '∞'}
          </p>
        </div>
        <Link
          href="/dashboard/uptime/new"
          className="px-4 py-2 text-sm bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded"
        >
          + New check
        </Link>
      </div>

      {overCap && (
        <div className="mb-4 p-3 bg-amber-900/40 border border-amber-700/40 rounded text-sm text-amber-200">
          You have {data.current_count} checks but your plan allows {data.plan_limit}. New POSTs are blocked until under cap. Delete a check or upgrade your plan.
        </div>
      )}

      {data.checks.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-8 text-center">
          <p className="text-slate-400 mb-4">No uptime checks yet.</p>
          <Link href="/dashboard/uptime/new" className="text-cyan-300 hover:underline">
            Create your first check
          </Link>
        </div>
      ) : (
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-800/50 text-left text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Target</th>
                <th className="px-4 py-3 font-medium">Probes</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody>
              {data.checks.map(c => (
                <tr key={c.id} className="border-t border-slate-800 hover:bg-slate-800/30">
                  <td className="px-4 py-3">
                    <Link href={`/dashboard/uptime/${c.id}`} className="text-cyan-300 hover:underline">
                      {c.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-slate-400">{c.check_type}</td>
                  <td className="px-4 py-3 font-mono text-xs text-slate-300">{c.target}</td>
                  <td className="px-4 py-3 text-slate-400">{c.probe_count}</td>
                  <td className="px-4 py-3 space-x-2">
                    <StatusBadge check={c} />
                    {c.alerted_cert_expiring === 1 && c.last_cert_days_left != null && (
                      <CertExpiringBadge days={c.last_cert_days_left} />
                    )}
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
