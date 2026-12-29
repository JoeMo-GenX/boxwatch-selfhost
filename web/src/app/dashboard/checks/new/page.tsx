'use client';

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { fetchWithAuth } from '@/lib/auth';
import { Button } from '@/components/ui/Button';

const API_URL = API_BASE;

type Server = { id: number; name: string; hostname: string; active: boolean };

const UNIT_SECONDS: Record<string, number> = { min: 60, hour: 3600, day: 86400 };

export default function NewCheckPage() {
  const router = useRouter();
  const search = useSearchParams();

  const [servers, setServers] = useState<Server[]>([]);
  const [name, setName] = useState('');
  const [serverId, setServerId] = useState<string>('');
  const [intervalVal, setIntervalVal] = useState('1');
  const [intervalUnit, setIntervalUnit] = useState<'min' | 'hour' | 'day'>('hour');
  const [graceVal, setGraceVal] = useState('5');
  const [graceUnit, setGraceUnit] = useState<'min' | 'hour'>('min');
  const [maxDurEnabled, setMaxDurEnabled] = useState(false);
  const [maxDurVal, setMaxDurVal] = useState('10');
  const [maxDurUnit, setMaxDurUnit] = useState<'min' | 'hour'>('min');
  const [alerts, setAlerts] = useState({ missed: true, fail: true, stuck: true, long: false });
  const [err, setErr] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState<{ current: number; limit: number; plan: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetchWithAuth(`${API_URL}/servers`)
      .then((r) => r.json())
      .then((data: any) => {
        const arr: Server[] = data?.servers || data || [];
        setServers(arr.filter((s) => s.active !== false));
      })
      .catch(() => setServers([]));
  }, []);

  useEffect(() => {
    const s = search?.get('server_id');
    if (s) setServerId(s);
  }, [search]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setUpgrade(null);
    setBusy(true);
    try {
      const payload = {
        name,
        server_id: serverId ? Number(serverId) : null,
        interval_seconds: Number(intervalVal) * UNIT_SECONDS[intervalUnit],
        grace_seconds: Number(graceVal) * UNIT_SECONDS[graceUnit],
        max_duration_seconds: maxDurEnabled
          ? Number(maxDurVal) * UNIT_SECONDS[maxDurUnit]
          : null,
        alert_on_missed: alerts.missed ? 1 : 0,
        alert_on_fail: alerts.fail ? 1 : 0,
        alert_on_stuck: alerts.stuck ? 1 : 0,
        alert_on_long: alerts.long && maxDurEnabled ? 1 : 0,
      };

      const response = await fetchWithAuth(`${API_URL}/cron-checks`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const body = await response.json().catch(() => ({}));

      if (response.status === 402 && body?.error === 'plan_limit_reached') {
        setUpgrade({ current: body.current, limit: body.limit, plan: body.plan });
        return;
      }

      if (!response.ok) {
        if (body?.error === 'validation_failed' && Array.isArray(body?.issues)) {
          setErr(body.issues.map((i: any) => `${i.field}: ${i.reason}`).join(' • '));
        } else {
          setErr(body?.error || body?.message || 'Failed to create check');
        }
        return;
      }

      router.push(`/dashboard/checks/${body.check.id}`);
    } catch (e: any) {
      setErr(e?.message || 'Failed to create check');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <Link href="/dashboard/checks" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-4">
          <ArrowLeft className="w-4 h-4" />
          Back to cron checks
        </Link>
        <h1 className="text-3xl font-bold text-white mb-2">New Cron Check</h1>
        <p className="text-slate-400">Monitor a scheduled job and get alerted when it misses or fails</p>
      </div>

      {upgrade && (
        <div className="bg-yellow-900/30 border border-yellow-500/40 rounded-xl p-4 text-sm text-yellow-300">
          You have reached the cron check limit ({upgrade.current}/{upgrade.limit}).
          Delete a check to create another.
        </div>
      )}

      {err && (
        <div className="bg-red-900/30 border border-red-500/40 rounded-xl p-4 text-sm text-red-300">
          {err}
        </div>
      )}

      <form onSubmit={submit} className="space-y-6">
        {/* Name */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Check Details</h2>
          <div className="space-y-2">
            <label htmlFor="name" className="block text-sm text-slate-400">Name</label>
            <input
              id="name"
              type="text"
              placeholder="e.g. nightly-backup"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
            />
          </div>
        </div>

        {/* Linked server */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-1">Linked Server <span className="text-slate-500 font-normal text-sm">(optional)</span></h2>
          <p className="text-sm text-slate-400 mb-4">Associate this check with a monitored server for context</p>
          <select
            value={serverId}
            onChange={(e) => setServerId(e.target.value)}
            className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
          >
            <option value="">— None —</option>
            {servers.map((s) => (
              <option key={s.id} value={s.id}>{s.name || s.hostname}</option>
            ))}
          </select>
        </div>

        {/* Schedule */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6 space-y-5">
          <h2 className="text-lg font-semibold text-white">Schedule</h2>

          <div>
            <label className="block text-sm text-slate-400 mb-2">Expected interval</label>
            <div className="flex gap-2">
              <input
                type="number"
                min={1}
                value={intervalVal}
                onChange={(e) => setIntervalVal(e.target.value)}
                className="w-28 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
              <select
                value={intervalUnit}
                onChange={(e) => setIntervalUnit(e.target.value as 'min' | 'hour' | 'day')}
                className="px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              >
                <option value="min">minutes</option>
                <option value="hour">hours</option>
                <option value="day">days</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm text-slate-400 mb-2">Grace period</label>
            <p className="text-xs text-slate-500 mb-2">How long after the expected ping time before alerting</p>
            <div className="flex gap-2">
              <input
                type="number"
                min={0}
                value={graceVal}
                onChange={(e) => setGraceVal(e.target.value)}
                className="w-28 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
              <select
                value={graceUnit}
                onChange={(e) => setGraceUnit(e.target.value as 'min' | 'hour')}
                className="px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              >
                <option value="min">minutes</option>
                <option value="hour">hours</option>
              </select>
            </div>
          </div>
        </div>

        {/* Max duration */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={maxDurEnabled}
              onChange={(e) => setMaxDurEnabled(e.target.checked)}
              className="w-4 h-4 rounded border-slate-600 text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0 bg-slate-800"
            />
            <div>
              <span className="text-sm font-medium text-white">Set a maximum duration</span>
              <p className="text-xs text-slate-400">Alert if the job runs longer than expected</p>
            </div>
          </label>
          {maxDurEnabled && (
            <div className="flex gap-2 mt-4">
              <input
                type="number"
                min={1}
                value={maxDurVal}
                onChange={(e) => setMaxDurVal(e.target.value)}
                className="w-28 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
              <select
                value={maxDurUnit}
                onChange={(e) => setMaxDurUnit(e.target.value as 'min' | 'hour')}
                className="px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              >
                <option value="min">minutes</option>
                <option value="hour">hours</option>
              </select>
            </div>
          )}
        </div>

        {/* Alert conditions */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Alert On</h2>
          <div className="space-y-3">
            {([
              ['missed', 'Missed ping', 'Job did not ping within the expected interval + grace period'],
              ['fail', 'Explicit failure', 'Job pinged the /fail endpoint'],
              ['stuck', 'Started but never finished', 'Job pinged /start but no /complete or /fail arrived'],
              ['long', maxDurEnabled ? 'Running too long' : 'Running too long (set max duration first)', 'Job exceeded the maximum duration'],
            ] as const).map(([k, label, desc]) => (
              <label key={k} className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                (alerts as any)[k] && !(k === 'long' && !maxDurEnabled)
                  ? 'bg-cyan-500/10 border-cyan-500/50'
                  : 'bg-slate-800/30 border-slate-700'
              } ${k === 'long' && !maxDurEnabled ? 'opacity-50 cursor-not-allowed' : ''}`}>
                <input
                  type="checkbox"
                  disabled={k === 'long' && !maxDurEnabled}
                  checked={(alerts as any)[k] && !(k === 'long' && !maxDurEnabled)}
                  onChange={(e) => setAlerts((a) => ({ ...a, [k]: e.target.checked }))}
                  className="mt-0.5 w-4 h-4 rounded border-slate-600 text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0 bg-slate-800"
                />
                <div>
                  <span className="text-sm font-medium text-white">{label}</span>
                  <p className="text-xs text-slate-400">{desc}</p>
                </div>
              </label>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={busy}
            className="px-6 py-3 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? 'Creating…' : 'Create Check'}
          </button>
          <Link
            href="/dashboard/checks"
            className="px-6 py-3 bg-slate-800 border border-slate-700 text-slate-300 font-medium rounded-lg hover:bg-slate-700 transition-colors"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  );
}
