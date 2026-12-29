'use client';

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

const API_URL = API_BASE;

type Server = { id: number; hostname: string };

export default function NewUptimeCheckPage() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [checkType, setCheckType] = useState<'http' | 'tcp' | 'tls_expiry'>('http');
  const [target, setTarget] = useState('');
  const [servers, setServers] = useState<Server[]>([]);
  const [selectedProbes, setSelectedProbes] = useState<number[]>([]);
  const [statusCodes, setStatusCodes] = useState('200-299');
  const [maxLatency, setMaxLatency] = useState('');
  const [bodyContains, setBodyContains] = useState('');
  const [followRedirects, setFollowRedirects] = useState(true);
  const [warnDays, setWarnDays] = useState('14');
  const [timeoutSec, setTimeoutSec] = useState('10');
  const [alertDown, setAlertDown] = useState(true);
  const [alertRecovery, setAlertRecovery] = useState(false);
  const [alertCert, setAlertCert] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState<{ current: number; limit: number; plan: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    (async () => {
      const token = localStorage.getItem('boxwatch_token');
      try {
        const res = await fetch(`${API_URL}/servers`, { headers: { Authorization: `Bearer ${token}` } });
        if (res.ok) {
          const data = await res.json();
          setServers(Array.isArray(data) ? data : (data.servers || []));
        }
      } catch {
        setServers([]);
      }
    })();
  }, []);

  function toggleProbe(id: number) {
    setSelectedProbes(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setUpgrade(null); setBusy(true);
    try {
      const token = localStorage.getItem('boxwatch_token');
      const payload: Record<string, unknown> = {
        name: name.trim(),
        check_type: checkType,
        target: target.trim(),
        probe_server_ids: selectedProbes,
        timeout_seconds: Number(timeoutSec) || 10,
        alert_on_down: alertDown ? 1 : 0,
        alert_on_recovery: alertRecovery ? 1 : 0,
        alert_on_cert_expiry: alertCert ? 1 : 0,
      };
      if (checkType === 'http') {
        payload.expected_status_codes = statusCodes || null;
        payload.max_latency_ms = maxLatency ? Number(maxLatency) : null;
        payload.body_contains = bodyContains || null;
        payload.follow_redirects = followRedirects ? 1 : 0;
      } else if (checkType === 'tls_expiry') {
        payload.tls_warn_days_before_expiry = Number(warnDays) || 14;
      }
      const res = await fetch(`${API_URL}/uptime-checks`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (res.status === 201) {
        router.push(`/dashboard/uptime/${body.check.id}`);
      } else if (res.status === 402) {
        setUpgrade({ current: body.current, limit: body.limit, plan: body.plan });
      } else if (body?.issues?.length) {
        setErr(body.issues.map((i: { field: string; reason: string }) => `${i.field}: ${i.reason}`).join(' • '));
      } else {
        setErr(body?.error || 'Failed to create check');
      }
    } catch (e: unknown) {
      setErr(e instanceof Error ? e.message : 'Failed to create check');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <Link href="/dashboard/uptime" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-4">
          <ArrowLeft className="w-4 h-4" />
          Back to uptime checks
        </Link>
        <h1 className="text-3xl font-bold text-white mb-2">New Uptime Check</h1>
        <p className="text-slate-400">Monitor a URL, TCP port, or TLS certificate from your servers</p>
      </div>

      {upgrade && (
        <div className="bg-yellow-900/30 border border-yellow-500/40 rounded-xl p-4 text-sm text-yellow-300">
          You have reached the uptime check limit ({upgrade.current}/{upgrade.limit}).
          Delete a check to create another.
        </div>
      )}
      {err && (
        <div className="bg-red-900/30 border border-red-500/40 rounded-xl p-4 text-sm text-red-300">{err}</div>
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
              value={name}
              onChange={e => setName(e.target.value)}
              required
              maxLength={100}
              className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              placeholder="Main site"
            />
          </div>
        </div>

        {/* Check Type */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Check Type</h2>
          <div className="flex gap-2 flex-wrap">
            {(['http', 'tcp', 'tls_expiry'] as const).map(t => (
              <button
                key={t}
                type="button"
                onClick={() => setCheckType(t)}
                className={`px-4 py-2 text-sm rounded-lg border transition-colors ${
                  checkType === t
                    ? 'bg-cyan-500/20 text-cyan-200 border-cyan-500/50'
                    : 'bg-slate-800/50 text-slate-400 border-slate-700 hover:border-slate-600 hover:text-slate-300'
                }`}
              >
                {t === 'http' ? 'HTTP / HTTPS' : t === 'tcp' ? 'TCP port' : 'TLS cert expiry'}
              </button>
            ))}
          </div>
        </div>

        {/* Target */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Target</h2>
          <input
            type="text"
            value={target}
            onChange={e => setTarget(e.target.value)}
            required
            className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
            placeholder={
              checkType === 'http'
                ? 'https://example.com/health'
                : checkType === 'tcp'
                ? '10.0.0.5:6379'
                : 'example.com:443'
            }
          />
        </div>

        {/* HTTP options */}
        {checkType === 'http' && (
          <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">HTTP Options</h2>
            <div className="space-y-2">
              <label className="block text-sm text-slate-400">Expected status codes</label>
              <input
                type="text"
                value={statusCodes}
                onChange={e => setStatusCodes(e.target.value)}
                placeholder="200-299"
                className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
              <p className="text-xs text-slate-500">e.g., &quot;200-299&quot; or &quot;200,201,404&quot;</p>
            </div>
            <div className="space-y-2">
              <label className="block text-sm text-slate-400">Max latency (ms, optional)</label>
              <input
                type="number"
                min={1}
                max={60000}
                value={maxLatency}
                onChange={e => setMaxLatency(e.target.value)}
                className="w-40 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm text-slate-400">Body contains (optional)</label>
              <input
                type="text"
                value={bodyContains}
                onChange={e => setBodyContains(e.target.value)}
                maxLength={500}
                className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
            </div>
            <label className="flex items-center gap-3 text-sm text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={followRedirects}
                onChange={e => setFollowRedirects(e.target.checked)}
                className="w-4 h-4 accent-cyan-500"
              />
              <span>Follow redirects</span>
            </label>
          </div>
        )}

        {/* TLS options */}
        {checkType === 'tls_expiry' && (
          <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-semibold text-white">TLS Options</h2>
            <div className="space-y-2">
              <label className="block text-sm text-slate-400">Warn N days before expiry</label>
              <input
                type="number"
                min={1}
                max={365}
                value={warnDays}
                onChange={e => setWarnDays(e.target.value)}
                className="w-40 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
              />
            </div>
          </div>
        )}

        {/* Timeout */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Timeout</h2>
          <div className="flex items-center gap-3">
            <input
              type="number"
              min={1}
              max={60}
              value={timeoutSec}
              onChange={e => setTimeoutSec(e.target.value)}
              className="w-28 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
            />
            <span className="text-sm text-slate-400">seconds</span>
          </div>
        </div>

        {/* Probe servers */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-1">Probe Servers</h2>
          <p className="text-sm text-slate-400 mb-4">Each selected server runs this check from its own network. At least one is required.</p>
          <div className="space-y-2 bg-slate-800/50 border border-slate-700 rounded-lg p-4 max-h-48 overflow-y-auto">
            {servers.length === 0 ? (
              <p className="text-sm text-slate-500">No servers found. Install the agent on at least one server first.</p>
            ) : (
              servers.map(s => (
                <label key={s.id} className="flex items-center gap-3 text-sm text-slate-300 cursor-pointer hover:text-white">
                  <input
                    type="checkbox"
                    checked={selectedProbes.includes(s.id)}
                    onChange={() => toggleProbe(s.id)}
                    className="w-4 h-4 accent-cyan-500"
                  />
                  <span>{s.hostname}</span>
                </label>
              ))
            )}
          </div>
          {selectedProbes.length === 0 && servers.length > 0 && (
            <p className="text-xs text-amber-400 mt-2">Select at least one probe server to enable the submit button.</p>
          )}
        </div>

        {/* Alert settings */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Alert When</h2>
          <div className="space-y-3">
            <label className="flex items-start gap-3 text-sm text-slate-300 cursor-pointer hover:text-white">
              <input
                type="checkbox"
                checked={alertDown}
                onChange={e => setAlertDown(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-cyan-500"
              />
              <div>
                <div className="font-medium">Down</div>
                <div className="text-xs text-slate-500">Majority of probes report failure across 2 consecutive aggregations</div>
              </div>
            </label>
            <label className="flex items-start gap-3 text-sm text-slate-300 cursor-pointer hover:text-white">
              <input
                type="checkbox"
                checked={alertRecovery}
                onChange={e => setAlertRecovery(e.target.checked)}
                className="w-4 h-4 mt-0.5 accent-cyan-500"
              />
              <div>
                <div className="font-medium">Recovery</div>
                <div className="text-xs text-slate-500">Back to up after being down</div>
              </div>
            </label>
            {checkType === 'tls_expiry' && (
              <label className="flex items-start gap-3 text-sm text-slate-300 cursor-pointer hover:text-white">
                <input
                  type="checkbox"
                  checked={alertCert}
                  onChange={e => setAlertCert(e.target.checked)}
                  className="w-4 h-4 mt-0.5 accent-cyan-500"
                />
                <div>
                  <div className="font-medium">Cert expiry approaching</div>
                  <div className="text-xs text-slate-500">Alert when certificate is within the warn window</div>
                </div>
              </label>
            )}
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => router.push('/dashboard/uptime')}
            className="px-4 py-2 text-sm text-slate-300 hover:text-white transition-colors"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || selectedProbes.length === 0}
            className="px-5 py-2 text-sm bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {busy ? 'Creating…' : 'Create check'}
          </button>
        </div>
      </form>
    </div>
  );
}
