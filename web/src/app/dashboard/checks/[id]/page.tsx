'use client';

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { authGet, authDelete, authPut } from '@/lib/auth';

const API_URL = API_BASE;

type Ping = {
  id: number;
  received_at: string;
  ping_type: 'start' | 'success' | 'fail';
  exit_code: number | null;
  duration_seconds: number | null;
  source_ip: string | null;
  body: string | null;
};

type CheckRow = {
  id: number;
  name: string;
  slug: string;
  server_id: number | null;
  server_hostname: string | null;
  interval_seconds: number;
  grace_seconds: number;
  max_duration_seconds: number | null;
  enabled: 0 | 1;
  status: 'new' | 'up' | 'grace' | 'down' | 'failing' | 'running_long';
  last_ping_at: string | null;
  last_start_at: string | null;
  last_success_at: string | null;
  last_fail_at: string | null;
  last_duration_seconds: number | null;
  last_exit_code: number | null;
  alert_on_missed: 0 | 1;
  alert_on_fail: 0 | 1;
  alert_on_stuck: 0 | 1;
  alert_on_long: 0 | 1;
};

type Detail = {
  check: CheckRow;
  ping_urls: { success: string; start: string; fail: string };
  pings: Ping[];
  pings_total: number;
};

function StatusBadge({ status, enabled }: { status: CheckRow['status']; enabled: 0 | 1 }) {
  if (enabled === 0) {
    return (
      <span className="inline-block px-2 py-0.5 text-xs rounded bg-slate-700 text-slate-300 italic">
        Paused
      </span>
    );
  }
  const config: Record<CheckRow['status'], { label: string; cls: string }> = {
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

function PingTypeBadge({ type }: { type: Ping['ping_type'] }) {
  const config = {
    success: 'text-emerald-400',
    start:   'text-cyan-400',
    fail:    'text-red-400',
  };
  return <span className={`font-medium ${config[type]}`}>{type}</span>;
}

function CopyableUrl({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <code className="flex-1 bg-slate-800 text-cyan-300 px-3 py-2 rounded text-xs overflow-x-auto whitespace-nowrap">
        {url}
      </code>
      <button
        type="button"
        onClick={() => {
          navigator.clipboard.writeText(url);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
        className="flex-shrink-0 px-3 py-2 text-xs bg-slate-700 hover:bg-slate-600 text-slate-200 rounded transition-colors"
      >
        {copied ? 'Copied!' : 'Copy'}
      </button>
    </div>
  );
}

function formatInterval(s: number) {
  if (s % 86400 === 0) return `${s / 86400}d`;
  if (s % 3600 === 0) return `${s / 3600}h`;
  if (s % 60 === 0) return `${s / 60}min`;
  return `${s}s`;
}

export default function CheckDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<Detail | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [toggling, setToggling] = useState(false);
  const [deleting, setDeleting] = useState(false);

  async function load() {
    try {
      const res = await authGet(`${API_URL}/cron-checks/${id}`);
      setData(res);
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to load');
    }
  }

  useEffect(() => {
    load();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function togglePause() {
    if (!data || toggling) return;
    setToggling(true);
    try {
      await authPut(`${API_URL}/cron-checks/${id}`, {
        enabled: data.check.enabled ? 0 : 1,
      });
      await load();
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to update');
    } finally {
      setToggling(false);
    }
  }

  async function handleDelete() {
    if (!confirm('Delete this check? Ping history is also removed.')) return;
    setDeleting(true);
    try {
      await authDelete(`${API_URL}/cron-checks/${id}`);
      router.push('/dashboard/checks');
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to delete');
      setDeleting(false);
    }
  }

  if (err) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="bg-red-900/30 border border-red-500/40 rounded-xl p-4 text-sm text-red-300">
          {err}
        </div>
        <Link href="/dashboard/checks" className="mt-4 inline-flex items-center gap-2 text-sm text-slate-400 hover:text-white">
          <ArrowLeft className="w-4 h-4" />
          Back to cron checks
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-4 max-w-3xl mx-auto">
        <div className="text-slate-400 animate-pulse">Loading…</div>
      </div>
    );
  }

  const c = data.check;

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div>
        <Link
          href="/dashboard/checks"
          className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-4 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to cron checks
        </Link>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3 flex-wrap">
            <h1 className="text-3xl font-bold text-white">{c.name}</h1>
            <StatusBadge status={c.status} enabled={c.enabled} />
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
        {c.server_hostname && (
          <p className="mt-1 text-sm text-slate-400">on {c.server_hostname}</p>
        )}
      </div>

      {/* Ping URLs */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6 space-y-5">
        <h2 className="text-lg font-semibold text-white">Ping URLs</h2>
        <div className="space-y-4">
          <div>
            <div className="text-xs text-slate-400 mb-1.5">Success <span className="text-slate-500">(default — call this when your job completes)</span></div>
            <CopyableUrl url={data.ping_urls.success} />
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-1.5">Start <span className="text-slate-500">(optional — call at job start to detect stuck jobs)</span></div>
            <CopyableUrl url={data.ping_urls.start} />
          </div>
          <div>
            <div className="text-xs text-slate-400 mb-1.5">
              Fail <span className="text-slate-500">(call on error; append <code className="text-cyan-400">/$?</code> to record exit code)</span>
            </div>
            <CopyableUrl url={data.ping_urls.fail} />
          </div>
        </div>
        <div>
          <p className="text-xs text-slate-400 font-medium mb-2">Drop-in cron wrapper example:</p>
          <pre className="bg-slate-800 text-cyan-300 px-4 py-3 rounded-lg text-xs overflow-x-auto leading-relaxed">
{`*/15 * * * * curl -fsS ${data.ping_urls.start} \\
  && (your-command \\
       && curl -fsS ${data.ping_urls.success} \\
       || curl -fsS ${data.ping_urls.fail}/$?)`}
          </pre>
        </div>
      </div>

      {/* Configuration */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Configuration</h2>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 text-sm">
          <div className="flex justify-between sm:block">
            <dt className="text-slate-400">Interval</dt>
            <dd className="text-white sm:mt-0.5">every {formatInterval(c.interval_seconds)}</dd>
          </div>
          <div className="flex justify-between sm:block">
            <dt className="text-slate-400">Grace period</dt>
            <dd className="text-white sm:mt-0.5">{formatInterval(c.grace_seconds)}</dd>
          </div>
          {c.max_duration_seconds !== null && (
            <div className="flex justify-between sm:block">
              <dt className="text-slate-400">Max duration</dt>
              <dd className="text-white sm:mt-0.5">{formatInterval(c.max_duration_seconds)}</dd>
            </div>
          )}
          <div className="flex justify-between sm:block">
            <dt className="text-slate-400">Linked server</dt>
            <dd className="text-white sm:mt-0.5">{c.server_hostname || '— None —'}</dd>
          </div>
          <div className="flex justify-between sm:block">
            <dt className="text-slate-400">Alert: missed ping</dt>
            <dd className={`sm:mt-0.5 ${c.alert_on_missed ? 'text-emerald-400' : 'text-slate-500'}`}>
              {c.alert_on_missed ? 'On' : 'Off'}
            </dd>
          </div>
          <div className="flex justify-between sm:block">
            <dt className="text-slate-400">Alert: explicit fail</dt>
            <dd className={`sm:mt-0.5 ${c.alert_on_fail ? 'text-emerald-400' : 'text-slate-500'}`}>
              {c.alert_on_fail ? 'On' : 'Off'}
            </dd>
          </div>
          <div className="flex justify-between sm:block">
            <dt className="text-slate-400">Alert: stuck job</dt>
            <dd className={`sm:mt-0.5 ${c.alert_on_stuck ? 'text-emerald-400' : 'text-slate-500'}`}>
              {c.alert_on_stuck ? 'On' : 'Off'}
            </dd>
          </div>
          <div className="flex justify-between sm:block">
            <dt className="text-slate-400">Alert: ran too long</dt>
            <dd className={`sm:mt-0.5 ${c.alert_on_long ? 'text-emerald-400' : 'text-slate-500'}`}>
              {c.alert_on_long ? 'On' : 'Off'}
            </dd>
          </div>
        </dl>
        <p className="mt-4 text-xs text-slate-500">
          To edit configuration, pause + delete + recreate (full edit form coming soon).
        </p>
      </div>

      {/* Recent pings */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">
          Recent Pings
          {data.pings_total > 0 && (
            <span className="ml-2 text-sm font-normal text-slate-400">({data.pings_total} total)</span>
          )}
        </h2>
        {data.pings.length === 0 ? (
          <p className="text-sm text-slate-400">
            No pings yet. Trigger one with the URLs above.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-slate-400 border-b border-slate-700">
                <tr>
                  <th className="pb-2 pr-4 font-medium">Received</th>
                  <th className="pb-2 pr-4 font-medium">Type</th>
                  <th className="pb-2 pr-4 font-medium">Exit code</th>
                  <th className="pb-2 pr-4 font-medium">Duration</th>
                  <th className="pb-2 font-medium">Source IP</th>
                </tr>
              </thead>
              <tbody>
                {data.pings.map((p) => (
                  <tr key={p.id} className="border-t border-slate-800 hover:bg-slate-800/30 transition-colors">
                    <td className="py-2.5 pr-4 text-slate-300 whitespace-nowrap">
                      {new Date(p.received_at).toLocaleString()}
                    </td>
                    <td className="py-2.5 pr-4">
                      <PingTypeBadge type={p.ping_type} />
                    </td>
                    <td className="py-2.5 pr-4 text-slate-300">{p.exit_code ?? '—'}</td>
                    <td className="py-2.5 pr-4 text-slate-300">
                      {p.duration_seconds != null ? `${p.duration_seconds}s` : '—'}
                    </td>
                    <td className="py-2.5 text-slate-400 font-mono text-xs">
                      {p.source_ip || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data.pings_total > data.pings.length && (
          <p className="mt-3 text-xs text-slate-500">
            Showing {data.pings.length} of {data.pings_total} pings
          </p>
        )}
      </div>
    </div>
  );
}
