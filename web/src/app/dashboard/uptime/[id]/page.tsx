'use client';

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

const API_URL = API_BASE;

export default function UptimeCheckDetailPage() {
  const params = useParams();
  const id = params?.id as string;
  const router = useRouter();
  const [data, setData] = useState<any | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function fetchData() {
    try {
      const token = localStorage.getItem('boxwatch_token');
      const res = await fetch(`${API_URL}/uptime-checks/${id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) { setErr(`HTTP ${res.status}`); return; }
      setData(await res.json());
    } catch (e: any) {
      setErr(e.message || 'Failed to load');
    }
  }

  useEffect(() => { fetchData(); }, [id]);

  async function togglePause() {
    if (!data || toggling) return;
    setToggling(true);
    try {
      const token = localStorage.getItem('boxwatch_token');
      await fetch(`${API_URL}/uptime-checks/${id}`, {
        method: 'PUT',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: data.check.enabled ? 0 : 1 }),
      });
      await fetchData();
    } catch (e: any) {
      setErr(e.message || 'Failed to update');
    } finally {
      setToggling(false);
    }
  }

  async function handleDelete() {
    if (!confirm('Delete this check and its history?')) return;
    setDeleting(true);
    try {
      const token = localStorage.getItem('boxwatch_token');
      await fetch(`${API_URL}/uptime-checks/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      router.push('/dashboard/uptime');
    } catch (e: any) {
      setErr(e.message || 'Failed to delete');
      setDeleting(false);
    }
  }

  if (err) {
    return (
      <div className="p-4 max-w-5xl mx-auto">
        <div className="bg-red-900/30 border border-red-500/40 rounded-xl p-4 text-sm text-red-300">
          {err}
        </div>
        <Link href="/dashboard/uptime" className="mt-4 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="w-4 h-4" />
          Back to uptime checks
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-4 max-w-5xl mx-auto">
        <div className="text-slate-400 animate-pulse">Loading…</div>
      </div>
    );
  }

  const c = data.check;
  const statusCls = c.last_status === 'up'
    ? 'bg-emerald-900/60 text-emerald-300 border-emerald-700/50'
    : c.last_status === 'degraded'
    ? 'bg-amber-900/60 text-amber-300 border-amber-700/50'
    : c.last_status === 'down'
    ? 'bg-red-900/60 text-red-300 border-red-700/50'
    : 'bg-slate-700/60 text-slate-300 border-slate-600/50';

  return (
    <div className="p-6 max-w-5xl mx-auto text-slate-200 space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link
            href="/dashboard/uptime"
            className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-4 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to uptime checks
          </Link>
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl font-bold text-white">{c.name}</h1>
            <span className={`inline-block px-2 py-0.5 text-xs rounded border ${statusCls}`}>
              {c.enabled === 0 ? 'Paused' : (c.last_status ?? 'unknown')}
            </span>
            {c.alerted_cert_expiring === 1 && c.last_cert_days_left != null && (
              <span className="inline-block px-2 py-0.5 text-xs rounded bg-orange-900/60 text-orange-300 border border-orange-700/50">
                Cert {c.last_cert_days_left < 0 ? 'expired' : `${c.last_cert_days_left}d`}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-400 mt-1">
            {c.check_type} • <code className="font-mono">{c.target}</code>
          </p>
        </div>
        <div className="flex gap-2 flex-shrink-0">
          <button
            onClick={togglePause}
            disabled={toggling}
            className="px-4 py-2 text-sm bg-slate-800 border border-slate-700 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {toggling ? '…' : c.enabled ? 'Pause' : 'Resume'}
          </button>
          <button
            onClick={handleDelete}
            disabled={deleting}
            className="px-4 py-2 text-sm bg-red-900/40 border border-red-700/50 hover:bg-red-900/70 text-red-300 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {deleting ? 'Deleting…' : 'Delete'}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div>
          <div className="text-xs text-slate-500">Uptime (last 24h)</div>
          <div className="text-2xl font-semibold text-emerald-300">
            {data.uptime_pct_24h != null ? `${data.uptime_pct_24h}%` : '—'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Probe servers</div>
          <div className="text-2xl font-semibold text-slate-200">
            {(data.probe_servers || []).length}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Interval</div>
          <div className="text-2xl font-semibold text-slate-200">
            {c.interval_seconds != null ? `${c.interval_seconds}s` : '—'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Port</div>
          <div className="text-2xl font-semibold text-slate-200">
            {c.port != null ? c.port : '—'}
          </div>
        </div>
      </div>

      {/* Per-probe status */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-4">
        <h2 className="text-sm font-semibold mb-3 text-slate-300">Per-probe status</h2>
        {(data.per_probe_latest || []).length === 0 ? (
          <p className="text-sm text-slate-500">No probe results yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-700">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Probe server</th>
                  <th className="pb-2 pr-4 font-medium">Status</th>
                  <th className="pb-2 pr-4 font-medium">Last result</th>
                  <th className="pb-2 pr-4 font-medium">Status code</th>
                  <th className="pb-2 font-medium">Latency</th>
                </tr>
              </thead>
              <tbody>
                {(data.per_probe_latest || []).map((p: any) => (
                  <tr key={p.server_id} className="border-t border-slate-800 hover:bg-slate-800/30 transition-colors">
                    <td className="py-2.5 pr-4 text-slate-200">{p.hostname}</td>
                    <td className="py-2.5 pr-4">
                      {p.ok == null
                        ? <span className="text-slate-500">no data yet</span>
                        : p.ok
                        ? <span className="text-emerald-300">up</span>
                        : <span className="text-red-300">down{p.error_kind ? ` (${p.error_kind})` : ''}</span>
                      }
                    </td>
                    <td className="py-2.5 pr-4 text-slate-400 text-xs">
                      {p.executed_at ? new Date(p.executed_at).toLocaleString() : '—'}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-400">{p.status_code ?? '—'}</td>
                    <td className="py-2.5 text-slate-400">
                      {p.latency_ms != null ? `${p.latency_ms} ms` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent results */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-4">
        <h2 className="text-sm font-semibold mb-3 text-slate-300">Recent results</h2>
        {(data.recent_results || []).length === 0 ? (
          <p className="text-sm text-slate-500">No results recorded yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-500 border-b border-slate-700">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Time</th>
                  <th className="pb-2 pr-4 font-medium">Server</th>
                  <th className="pb-2 pr-4 font-medium">Result</th>
                  <th className="pb-2 pr-4 font-medium">Status code</th>
                  <th className="pb-2 font-medium">Latency</th>
                </tr>
              </thead>
              <tbody>
                {(data.recent_results || []).slice(0, 50).map((r: any) => (
                  <tr key={r.id} className="border-t border-slate-800 hover:bg-slate-800/30 transition-colors">
                    <td className="py-1.5 pr-4 text-slate-400 text-xs whitespace-nowrap">
                      {new Date(r.executed_at).toLocaleString()}
                    </td>
                    <td className="py-1.5 pr-4 text-slate-400 text-xs">{r.hostname}</td>
                    <td className="py-1.5 pr-4">
                      {r.ok
                        ? <span className="text-emerald-300">ok</span>
                        : <span className="text-red-300">{r.error_kind || 'fail'}</span>
                      }
                    </td>
                    <td className="py-1.5 pr-4 text-slate-400 text-xs">{r.status_code ?? '—'}</td>
                    <td className="py-1.5 text-slate-400 text-xs">
                      {r.latency_ms != null ? `${r.latency_ms} ms` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(data.recent_results || []).length > 50 && (
          <p className="mt-3 text-xs text-slate-500">Showing 50 of {data.recent_results.length} results</p>
        )}
      </div>
    </div>
  );
}
