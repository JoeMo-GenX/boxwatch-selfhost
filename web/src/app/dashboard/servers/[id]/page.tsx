'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { ArrowLeft, Cpu, HardDrive, Activity, Clock, Pencil, Check, X, Copy, CheckCircle, TrendingUp, Shield, Trash2 } from 'lucide-react'
import Link from 'next/link'

interface Server {
  id: string
  name: string
  hostname: string
  ip: string
  os: string
  status: string
  last_seen: string
  last_agent_version?: string | null
  uptime?: {
    h24: number
    d7: number
    d30: number
    d90: number
  }
  disk_projection?: {
    days_until_full: number | null
    slope_per_day: number
    current_disk: number
    data_quality: string
  }
  metrics: {
    cpu: number
    memory: number
    disk: number
    disk_mnt?: number
    load_1m: number
    load_5m: number
    load_15m: number
    uptime: number
  }
}

interface MetricHistory {
  cpu: number | null
  memory: number | null
  disk: number | null
  disk_mnt: number | null
  load: number | null
  timestamp: string
}

// Simple line chart component
function MetricChart({
  data,
  dataKey,
  color,
  label
}: {
  data: MetricHistory[]
  dataKey: keyof MetricHistory
  color: string
  label: string
}) {
  if (!data || data.length === 0) return null

  const values = data.map(d => d[dataKey] as number | null).filter(v => v !== null) as number[]
  if (values.length === 0) return null

  const max = Math.max(...values, 100)
  const min = 0
  const range = max - min || 1

  const width = 100
  const height = 40
  const padding = 2

  const points = data
    .map((d, i) => {
      const value = d[dataKey] as number | null
      if (value === null) return null
      const x = padding + (i / (data.length - 1 || 1)) * (width - 2 * padding)
      const y = height - padding - ((value - min) / range) * (height - 2 * padding)
      return `${x},${y}`
    })
    .filter(Boolean)
    .join(' ')

  const currentValue = values[values.length - 1]
  const avgValue = values.reduce((a, b) => a + b, 0) / values.length

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-slate-400">{label}</span>
        <span className="text-sm font-medium text-white">{currentValue?.toFixed(1)}%</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-12">
        <polyline
          fill="none"
          stroke={color}
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          points={points}
        />
      </svg>
      <div className="flex justify-between text-xs text-slate-500 mt-1">
        <span>Avg: {avgValue.toFixed(1)}%</span>
        <span>{data.length} points</span>
      </div>

    </div>
  )
}


function CronChecksPanel({ serverId }: { serverId: number }) {
  const API_URL = API_BASE;
  const [checks, setChecks] = useState<any[] | null>(null);

  useEffect(() => {
    const token = localStorage.getItem("boxwatch_token");
    fetch(`${API_URL}/cron-checks`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    })
      .then((r) => r.json())
      .then((res: any) => {
        const all: any[] = res?.checks || (Array.isArray(res) ? res : []);
        setChecks(all.filter((c: any) => c.server_id === serverId));
      })
      .catch(() => setChecks([]));
  }, [serverId]);

  if (checks === null) return null;

  return (
    <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold text-white">Cron Checks</h2>
        <Link
          href={`/dashboard/checks/new?server_id=${serverId}`}
          className="text-sm text-cyan-400 hover:text-cyan-300"
        >
          + Add check
        </Link>
      </div>
      {checks.length === 0 ? (
        <p className="text-sm text-slate-400">No checks linked to this server.</p>
      ) : (
        <ul className="space-y-2">
          {checks.map((c) => (
            <li
              key={c.id}
              className="flex items-center justify-between border-t border-slate-700 pt-2"
            >
              <Link
                href={`/dashboard/checks/${c.id}`}
                className="text-cyan-400 hover:text-cyan-300 font-medium text-sm"
              >
                {c.name}
              </Link>
              <span className="text-xs text-slate-400">
                {c.status} · last ping{" "}
                {c.last_ping_at
                  ? new Date(c.last_ping_at).toLocaleString()
                  : "—"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ProcessStatusBadge({ status }: { status: string }) {
  const config: Record<string, { label: string; cls: string }> = {
    pending:  { label: 'Pending',  cls: 'bg-slate-700/60 text-slate-300 border border-slate-600/50' },
    up:       { label: 'Up',       cls: 'bg-emerald-900/60 text-emerald-300 border border-emerald-700/50' },
    down:     { label: 'Down',     cls: 'bg-red-900/60 text-red-300 border border-red-700/50' },
    alerting: { label: 'Alerting', cls: 'bg-amber-900/60 text-amber-300 border border-amber-700/50' },
    paused:   { label: 'Paused',   cls: 'bg-slate-700/60 text-slate-400 italic border border-slate-600/50' },
  };
  const c = config[status] || config.pending;
  return <span className={`inline-block px-2 py-0.5 text-xs rounded ${c.cls}`}>{c.label}</span>;
}

function AddProcessModal({ serverId, planLimit, currentCount, plan, onClose, onAdded }:
  { serverId: number; planLimit: number | null; currentCount: number; plan: string;
    onClose: () => void; onAdded: () => void }) {
  const API_URL = API_BASE;
  const [name, setName] = useState('');
  const [alerts, setAlerts] = useState({ down: true, restart: false, cpu: false, memory: false });
  const [cpuThresh, setCpuThresh] = useState('50');
  const [memThresh, setMemThresh] = useState('25');
  const [err, setErr] = useState<string | null>(null);
  const [upgrade, setUpgrade] = useState<{ current: number; limit: number; plan: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null); setUpgrade(null); setBusy(true);
    try {
      const token = localStorage.getItem('boxwatch_token');
      const payload = {
        process_name: name.trim(),
        alert_on_down: alerts.down ? 1 : 0,
        alert_on_restart: alerts.restart ? 1 : 0,
        alert_on_cpu: alerts.cpu ? 1 : 0,
        alert_on_memory: alerts.memory ? 1 : 0,
        cpu_threshold_pct: Number(cpuThresh),
        memory_threshold_pct: Number(memThresh),
      };
      const res = await fetch(`${API_URL}/servers/${serverId}/processes`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json();
      if (res.status === 201) {
        onAdded();
        return;
      }
      if (res.status === 402) {
        setUpgrade({ current: body.current, limit: body.limit, plan: body.plan });
      } else if (res.status === 409) {
        setErr(`Already watching ${body.process_name || name} on this server.`);
      } else if (body?.issues?.length) {
        setErr(body.issues.map((i: any) => `${i.field}: ${i.reason}`).join(' • '));
      } else {
        setErr(body?.error || 'Failed to add process');
      }
    } catch (e: any) {
      setErr(e?.message || 'Failed to add process');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50">
      <div className="bg-slate-900 border border-slate-700 rounded-xl p-6 w-full max-w-md text-slate-200">
        <h3 className="text-lg font-semibold mb-4">Watch a new process</h3>
        {upgrade && (
          <div className="mb-3 p-2 bg-amber-900/40 border border-amber-700/40 rounded text-sm text-amber-200">
            Plan limit reached: {upgrade.current} / {upgrade.limit} per server on {upgrade.plan}.
          </div>
        )}
        {err && (
          <div className="mb-3 p-2 bg-red-900/40 border border-red-700/40 rounded text-sm text-red-200">{err}</div>
        )}
        <form onSubmit={submit} className="space-y-3">
          <div>
            <label className="block text-sm mb-1">Process name</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              maxLength={100}
              className="w-full px-3 py-2 bg-slate-800 border border-slate-700 rounded text-slate-200"
              placeholder="nginx"
            />
            <p className="text-xs text-slate-500 mt-1">
              Use the exact command name shown by <code>pgrep -l</code> (e.g., nginx, postgres, redis-server, node).
            </p>
          </div>

          <fieldset>
            <legend className="text-sm mb-2">Alert when</legend>
            <div className="space-y-1 text-sm">
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={alerts.down}
                  onChange={(e) => setAlerts(a => ({ ...a, down: e.target.checked }))} />
                <span>Process not running (count = 0)</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={alerts.restart}
                  onChange={(e) => setAlerts(a => ({ ...a, restart: e.target.checked }))} />
                <span>Process restarted</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={alerts.cpu}
                  onChange={(e) => setAlerts(a => ({ ...a, cpu: e.target.checked }))} />
                <span>CPU above</span>
                <input type="number" min={1} max={100} value={cpuThresh}
                  onChange={(e) => setCpuThresh(e.target.value)}
                  disabled={!alerts.cpu}
                  className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-slate-200 disabled:opacity-50" />
                <span>%</span>
              </label>
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={alerts.memory}
                  onChange={(e) => setAlerts(a => ({ ...a, memory: e.target.checked }))} />
                <span>Memory above</span>
                <input type="number" min={1} max={100} value={memThresh}
                  onChange={(e) => setMemThresh(e.target.value)}
                  disabled={!alerts.memory}
                  className="w-16 px-2 py-1 bg-slate-800 border border-slate-700 rounded text-slate-200 disabled:opacity-50" />
                <span>% of host RAM</span>
              </label>
            </div>
          </fieldset>

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-3 py-1.5 text-sm text-slate-300 hover:text-slate-100">
              Cancel
            </button>
            <button type="submit" disabled={busy}
              className="px-3 py-1.5 text-sm bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded disabled:opacity-50">
              {busy ? 'Adding…' : 'Watch'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function ProcessesPanel({ serverId, lastAgentVersion }: { serverId: number; lastAgentVersion: string | null }) {
  const API_URL = API_BASE;
  const [data, setData] = useState<any | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [bannerDismissed, setBannerDismissed] = useState(false);

  const fetchData = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token');
      const res = await fetch(`${API_URL}/servers/${serverId}/processes`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) setData(await res.json());
    } catch {
      // swallow
    }
  };

  useEffect(() => { fetchData(); }, [serverId]);

  if (data === null) return null;

  const isOldAgent = data.processes.length > 0 && (lastAgentVersion === null || lastAgentVersion < '2.0');

  const handleDelete = async (procId: number) => {
    if (!confirm('Stop watching this process? Sample history will be removed.')) return;
    const token = localStorage.getItem('boxwatch_token');
    await fetch(`${API_URL}/servers/${serverId}/processes/${procId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    });
    fetchData();
  };

  const togglePause = async (proc: any) => {
    const token = localStorage.getItem('boxwatch_token');
    await fetch(`${API_URL}/servers/${serverId}/processes/${proc.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: proc.enabled ? 0 : 1 }),
    });
    fetchData();
  };

  return (
    <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6 mt-6 text-slate-200">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h2 className="text-lg font-semibold">Processes</h2>
          <p className="text-xs text-slate-400">
            {data.current_count} / {data.plan_limit ?? '∞'} watched on this server
          </p>
        </div>
        <button
          onClick={() => setShowAdd(true)}
          className="px-3 py-1.5 text-sm bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/40 rounded"
        >
          + Watch new
        </button>
      </div>

      {isOldAgent && !bannerDismissed && (
        <div className="mb-4 p-3 bg-amber-900/40 border border-amber-700/40 rounded text-sm text-amber-200 flex items-start justify-between gap-3">
          <div>
            <strong>Agent update needed.</strong> This server&apos;s agent is from before May 2026 and doesn&apos;t collect process data. Re-run the install command to update.
          </div>
          <button onClick={() => setBannerDismissed(true)} className="text-amber-300 hover:text-amber-100 text-xl leading-none">×</button>
        </div>
      )}

      {data.processes.length === 0 ? (
        <p className="text-sm text-slate-400">No processes watched yet. Click <b>+ Watch new</b> to add one.</p>
      ) : (
        <ul className="space-y-1">
          {data.processes.map((p: any) => (
            <li key={p.id} className="flex items-center justify-between border-t border-slate-800 pt-2">
              <div className="flex items-center gap-3">
                <ProcessStatusBadge status={p.status} />
                <span className="font-medium">{p.process_name}</span>
                <span className="text-xs text-slate-400">
                  {p.status === 'pending' ? 'Waiting for first sample…'
                    : p.status === 'down' ? 'count=0'
                    : `count=${p.last_count} · cpu=${p.last_cpu}% · mem=${p.last_rss_pct}%`}
                </span>
              </div>
              <div className="flex gap-2 text-xs">
                <button onClick={() => togglePause(p)} className="text-slate-300 hover:text-slate-100">
                  {p.enabled ? 'Pause' : 'Resume'}
                </button>
                <button onClick={() => handleDelete(p.id)} className="text-red-400 hover:text-red-300">
                  Remove
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {showAdd && (
        <AddProcessModal
          serverId={serverId}
          planLimit={data.plan_limit}
          currentCount={data.current_count}
          plan={data.plan}
          onClose={() => setShowAdd(false)}
          onAdded={() => { setShowAdd(false); fetchData(); }}
        />
      )}
    </div>
  );
}

function ProbingPanel({ serverId, lastAgentVersion }: { serverId: number; lastAgentVersion: string | null }) {
  const API_URL = API_BASE;
  const [checks, setChecks] = useState<any[] | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const token = localStorage.getItem('boxwatch_token');
        const res = await fetch(`${API_URL}/uptime-checks`, { headers: { Authorization: `Bearer ${token}` } });
        if (!res.ok) { setChecks([]); return; }
        const data = await res.json();
        const linked = (data.checks || []).filter((c: any) =>
          (c.probe_servers || []).some((s: any) => s.id === serverId)
        );
        setChecks(linked);
      } catch {
        setChecks([]);
      }
    })();
  }, [serverId]);

  if (checks === null) return null;

  const isOldAgent = checks.length > 0 && (lastAgentVersion === null || lastAgentVersion < '2.1');

  return (
    <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6 mt-6 text-slate-200">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-semibold">Probing</h2>
      </div>

      {isOldAgent && (
        <div className="mb-4 p-3 bg-amber-900/40 border border-amber-700/40 rounded text-sm text-amber-200">
          <strong>Agent update needed.</strong> This server&apos;s agent is from before May 2026 (v2.1) and doesn&apos;t execute uptime checks. Re-run the install command to update.
        </div>
      )}

      {checks.length === 0 ? (
        <p className="text-sm text-slate-400">This server isn&apos;t probing any uptime checks yet. <Link href="/dashboard/uptime/new" className="text-cyan-300 hover:underline">Create one</Link>.</p>
      ) : (
        <ul className="space-y-1">
          {checks.map(c => (
            <li key={c.id} className="flex items-center justify-between border-t border-slate-800 pt-2">
              <Link href={`/dashboard/uptime/${c.id}`} className="text-cyan-300 hover:underline">
                {c.name}
              </Link>
              <span className="text-xs text-slate-400">{c.check_type} • {c.last_status}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ServerDetailPage() {
  const params = useParams()
  const serverId = params.id as string

  const [server, setServer] = useState<Server | null>(null)
  const [loading, setLoading] = useState(true)
  const [editingName, setEditingName] = useState(false)
  const [newName, setNewName] = useState('')
  const [saving, setSaving] = useState(false)
  const [deletingServer, setDeletingServer] = useState(false)
  const [apiKey, setApiKey] = useState('')
  const [copiedMarkdown, setCopiedMarkdown] = useState(false)
  const [copiedHTML, setCopiedHTML] = useState(false)
  const [badgeType, setBadgeType] = useState<'uptime' | 'status'>('uptime')
  const [history, setHistory] = useState<MetricHistory[]>([])
  const [historyHours, setHistoryHours] = useState(24)
  const [loadingHistory, setLoadingHistory] = useState(false)
  const [uptimeTab, setUptimeTab] = useState<'h24' | 'd7' | 'd30' | 'd90'>('d30')

  const API_URL = API_BASE

  const startEditingName = () => {
    setNewName(server?.name || server?.hostname || '')
    setEditingName(true)
  }

  const cancelEditingName = () => {
    setEditingName(false)
    setNewName('')
  }

  const saveServerName = async () => {
    if (!newName.trim() || !server) return

    setSaving(true)
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/servers/${serverId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: newName.trim() }),
      })

      if (!response.ok) throw new Error('Failed to update server')

      setServer({ ...server, name: newName.trim() })
      setEditingName(false)
    } catch (error) {
      console.error('Failed to update server name:', error)
      alert('Failed to update server name')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteServer = async () => {
    if (!server) return
    const label = server.name || server.hostname
    if (!confirm(`Delete "${label}"? This permanently removes the server and all of its metric history, watched processes, and uptime probe data. This cannot be undone.\n\nIf this machine is still running, remove the agent from it first (curl -sL https://boxwatch.app/uninstall.sh | bash) or the server will reappear on its next heartbeat.`)) return

    setDeletingServer(true)
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/servers/${serverId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      })
      if (!response.ok) throw new Error('Failed to delete server')
      window.location.href = '/dashboard/servers'
    } catch (error) {
      console.error('Failed to delete server:', error)
      alert('Failed to delete server. Please try again.')
      setDeletingServer(false)
    }
  }

  useEffect(() => {
    loadServer()
    loadApiKey()
    loadHistory()
    const interval = setInterval(loadServer, 30000)
    return () => clearInterval(interval)
  }, [serverId])

  useEffect(() => {
    loadHistory()
  }, [historyHours])

  const loadHistory = async () => {
    setLoadingHistory(true)
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/servers/${serverId}/history?hours=${historyHours}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) return

      const data = await response.json()
      setHistory(data.history || [])
    } catch (error) {
      console.error('Failed to load history:', error)
    } finally {
      setLoadingHistory(false)
    }
  }

  const loadApiKey = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/api-keys`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) return

      const data = await response.json()
      // Find a full scope API key
      const fullKey = data.keys?.find((k: any) => k.scope === 'full')
      if (fullKey) {
        setApiKey(fullKey.key)
      }
    } catch (error) {
      console.error('Failed to load API key:', error)
    }
  }

  const copyToClipboard = async (text: string, type: 'markdown' | 'html') => {
    try {
      await navigator.clipboard.writeText(text)
      if (type === 'markdown') {
        setCopiedMarkdown(true)
        setTimeout(() => setCopiedMarkdown(false), 2000)
      } else {
        setCopiedHTML(true)
        setTimeout(() => setCopiedHTML(false), 2000)
      }
    } catch (error) {
      console.error('Failed to copy:', error)
    }
  }

  const loadServer = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/servers/${serverId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) throw new Error('Failed to load server')

      const data = await response.json()
      setServer(data.server)
    } catch (error) {
      console.error('Failed to load server:', error)
    } finally {
      setLoading(false)
    }
  }

  const formatUptime = (seconds: number) => {
    const days = Math.floor(seconds / 86400)
    const hours = Math.floor((seconds % 86400) / 3600)
    const mins = Math.floor((seconds % 3600) / 60)
    if (days > 0) return `${days}d ${hours}h`
    if (hours > 0) return `${hours}h ${mins}m`
    return `${mins}m`
  }

  const formatTimeAgo = (dateStr: string) => {
    const date = new Date(dateStr)
    const now = new Date()
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000)

    if (seconds < 60) return 'Just now'
    if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
    if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
    return `${Math.floor(seconds / 86400)}d ago`
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'online': return 'bg-emerald-500'
      case 'warning': return 'bg-yellow-500'
      case 'offline': return 'bg-red-500'
      default: return 'bg-slate-500'
    }
  }

  const getMetricColor = (value: number) => {
    if (value >= 90) return 'bg-red-500'
    if (value >= 70) return 'bg-yellow-500'
    return 'bg-cyan-500'
  }

  const getUptimeColor = (value: number) => {
    if (value >= 99.5) return 'text-emerald-400'
    if (value >= 95) return 'text-amber-400'
    return 'text-red-400'
  }

  const getUptimeBgColor = (value: number) => {
    if (value >= 99.5) return 'bg-emerald-500/10 border-emerald-500/30'
    if (value >= 95) return 'bg-amber-500/10 border-amber-500/30'
    return 'bg-red-500/10 border-red-500/30'
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  if (!server) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-400">Server not found</p>
        <Link href="/dashboard/servers" className="text-cyan-400 hover:text-cyan-300 mt-4 inline-block">
          Back to servers
        </Link>
      </div>
    )
  }

  const uptimeValue = server.uptime ? server.uptime[uptimeTab] : null
  const badgeUrl = `${API_URL}/badge/${serverId}?style=${badgeType}`
  const markdownEmbed = `![${badgeType === 'uptime' ? 'Uptime' : 'Status'}](${API_URL}/badge/${serverId}?style=${badgeType})`
  const htmlEmbed = `<img src="${API_URL}/badge/${serverId}?style=${badgeType}" alt="${badgeType === 'uptime' ? 'Uptime' : 'Status'}" />`

  return (
    <div className="space-y-6">
      <div>
        <Link href="/dashboard/servers" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-4">
          <ArrowLeft className="w-4 h-4" />
          Back to servers
        </Link>
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-4">
          <div className={`w-4 h-4 rounded-full ${getStatusColor(server.status)}`} />
          <div>
            {editingName ? (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') saveServerName()
                    if (e.key === 'Escape') cancelEditingName()
                  }}
                  className="text-2xl font-bold bg-slate-800 border border-slate-600 rounded-lg px-3 py-1 text-white focus:border-cyan-500 outline-none"
                  autoFocus
                  disabled={saving}
                />
                <button
                  onClick={saveServerName}
                  disabled={saving}
                  className="p-2 bg-emerald-500/20 border border-emerald-500/50 rounded-lg text-emerald-400 hover:bg-emerald-500/30 transition-colors disabled:opacity-50"
                >
                  <Check className="w-5 h-5" />
                </button>
                <button
                  onClick={cancelEditingName}
                  disabled={saving}
                  className="p-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-400 hover:bg-slate-700 transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <h1 className="text-3xl font-bold text-white">{server.name || server.hostname}</h1>
                <button
                  onClick={startEditingName}
                  className="p-2 bg-slate-800/50 border border-slate-700 rounded-lg text-slate-400 hover:text-white hover:bg-slate-700 transition-colors"
                  title="Rename server"
                >
                  <Pencil className="w-4 h-4" />
                </button>
              </div>
            )}
            <p className="text-slate-400 mt-1">{server.hostname} &bull; {server.ip}</p>
          </div>
          </div>
          <button
            onClick={handleDeleteServer}
            disabled={deletingServer}
            className="flex items-center gap-2 px-4 py-2 bg-red-500/10 border border-red-500/40 rounded-lg text-red-400 hover:bg-red-500/20 transition-colors disabled:opacity-50 shrink-0"
            title="Delete this server"
          >
            <Trash2 className="w-4 h-4" />
            {deletingServer ? 'Deleting\u2026' : 'Delete server'}
          </button>
        </div>
      </div>

      {/* Uptime SLA Display */}
      {server.uptime && (
        <div className={`border rounded-xl p-6 ${getUptimeBgColor(uptimeValue ?? 0)}`}>
          <div className="flex items-center gap-2 mb-4">
            <Shield className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">Uptime SLA</h2>
          </div>
          <div className="flex items-center gap-4 mb-4">
            {(['h24', 'd7', 'd30', 'd90'] as const).map(tab => (
              <button
                key={tab}
                onClick={() => setUptimeTab(tab)}
                className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                  uptimeTab === tab
                    ? 'bg-cyan-500/20 border border-cyan-500/50 text-cyan-400'
                    : 'bg-slate-800 border border-slate-700 text-slate-400 hover:bg-slate-700'
                }`}
              >
                {tab === 'h24' ? '24h' : tab === 'd7' ? '7d' : tab === 'd30' ? '30d' : '90d'}
              </button>
            ))}
          </div>
          <div className="flex items-baseline gap-2">
            <span className={`text-5xl font-bold ${getUptimeColor(uptimeValue ?? 0)}`}>
              {uptimeValue !== null && uptimeValue !== undefined ? `${uptimeValue.toFixed(2)}%` : 'N/A'}
            </span>
            <span className="text-slate-400 text-sm">
              {uptimeTab === 'h24' ? 'last 24 hours' : uptimeTab === 'd7' ? 'last 7 days' : uptimeTab === 'd30' ? 'last 30 days' : 'last 90 days'}
            </span>
          </div>
        </div>
      )}

      {/* Current Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <div className="flex items-center gap-2 text-slate-400 mb-2">
            <Cpu className="w-4 h-4" />
            <span className="text-sm">CPU Usage</span>
          </div>
          <div className="text-3xl font-bold text-white">{server.metrics.cpu?.toFixed(1) ?? 0}%</div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-2">
            <div className={`h-2 rounded-full transition-all ${getMetricColor(server.metrics.cpu ?? 0)}`} style={{ width: `${server.metrics.cpu ?? 0}%` }} />
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <div className="flex items-center gap-2 text-slate-400 mb-2">
            <Activity className="w-4 h-4" />
            <span className="text-sm">Memory Usage</span>
          </div>
          <div className="text-3xl font-bold text-white">{server.metrics.memory?.toFixed(1) ?? 0}%</div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-2">
            <div className={`h-2 rounded-full transition-all ${getMetricColor(server.metrics.memory ?? 0)}`} style={{ width: `${server.metrics.memory ?? 0}%` }} />
          </div>
        </div>

        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <div className="flex items-center gap-2 text-slate-400 mb-2">
            <HardDrive className="w-4 h-4" />
            <span className="text-sm">Disk Usage (/)</span>
          </div>
          <div className="text-3xl font-bold text-white">{server.metrics.disk?.toFixed(1) ?? 0}%</div>
          <div className="mt-2 w-full bg-slate-800 rounded-full h-2">
            <div className={`h-2 rounded-full transition-all ${getMetricColor(server.metrics.disk ?? 0)}`} style={{ width: `${server.metrics.disk ?? 0}%` }} />
          </div>
        </div>

        {server.metrics.disk_mnt !== undefined && server.metrics.disk_mnt !== null && (
          <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
            <div className="flex items-center gap-2 text-slate-400 mb-2">
              <HardDrive className="w-4 h-4" />
              <span className="text-sm">Disk Usage (/mnt)</span>
            </div>
            <div className="text-3xl font-bold text-white">{server.metrics.disk_mnt?.toFixed(1) ?? 0}%</div>
            <div className="mt-2 w-full bg-slate-800 rounded-full h-2">
              <div className={`h-2 rounded-full transition-all ${getMetricColor(server.metrics.disk_mnt ?? 0)}`} style={{ width: `${server.metrics.disk_mnt ?? 0}%` }} />
            </div>
          </div>
        )}

        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <div className="flex items-center gap-2 text-slate-400 mb-2">
            <Clock className="w-4 h-4" />
            <span className="text-sm">Uptime</span>
          </div>
          <div className="text-3xl font-bold text-white">{formatUptime(server.metrics.uptime ?? 0)}</div>
          <div className="mt-2 text-sm text-slate-500">
            Load: {server.metrics.load_1m?.toFixed(2)} / {server.metrics.load_5m?.toFixed(2)} / {server.metrics.load_15m?.toFixed(2)}
          </div>
        </div>
      </div>

      {/* Disk Projection */}
      {server.disk_projection && (
        <div className={`border rounded-xl p-6 ${
          server.disk_projection.days_until_full !== null && server.disk_projection.days_until_full < 7
            ? 'bg-red-500/10 border-red-500/30'
            : server.disk_projection.days_until_full !== null && server.disk_projection.days_until_full < 30
            ? 'bg-amber-500/10 border-amber-500/30'
            : 'bg-slate-900/60 border-slate-700/50'
        }`}>
          <div className="flex items-center gap-2 mb-3">
            <TrendingUp className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">Disk Projection</h2>
          </div>
          {server.disk_projection.days_until_full !== null ? (
            <div>
              <p className={`text-lg font-medium ${
                server.disk_projection.days_until_full < 7 ? 'text-red-400' :
                server.disk_projection.days_until_full < 30 ? 'text-amber-400' : 'text-slate-300'
              }`}>
                Disk projected full in {Math.round(server.disk_projection.days_until_full)} days
              </p>
              <p className="text-sm text-slate-400 mt-1">
                Growing at {server.disk_projection.slope_per_day?.toFixed(2)}% per day &bull; Currently at {server.disk_projection.current_disk?.toFixed(1)}%
              </p>
            </div>
          ) : (
            <p className="text-lg font-medium text-emerald-400">No concern &mdash; disk usage is stable</p>
          )}
          <div className="mt-2 flex items-center gap-2">
            <span className="text-xs text-slate-500">Data quality:</span>
            <span className={`text-xs px-2 py-0.5 rounded-full ${
              server.disk_projection.data_quality === 'good' ? 'bg-emerald-500/20 text-emerald-400' :
              server.disk_projection.data_quality === 'fair' ? 'bg-amber-500/20 text-amber-400' :
              'bg-slate-500/20 text-slate-400'
            }`}>
              {server.disk_projection.data_quality || 'unknown'}
            </span>
          </div>
        </div>
      )}

      {/* Server Info */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Server Information</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <span className="text-slate-400">Hostname</span>
            <p className="text-white font-medium">{server.hostname}</p>
          </div>
          <div>
            <span className="text-slate-400">IP Address</span>
            <p className="text-white font-medium">{server.ip}</p>
          </div>
          <div>
            <span className="text-slate-400">Operating System</span>
            <p className="text-white font-medium">{server.os || 'Unknown'}</p>
          </div>
          <div>
            <span className="text-slate-400">Last Seen</span>
            <p className="text-white font-medium">{formatTimeAgo(server.last_seen)}</p>
          </div>
        </div>
      </div>

      {/* Metrics History */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-cyan-400" />
            <h2 className="text-lg font-semibold text-white">Metrics History</h2>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={historyHours}
              onChange={(e) => setHistoryHours(parseInt(e.target.value))}
              className="px-3 py-1.5 bg-slate-800 border border-slate-700 rounded-lg text-sm text-white focus:border-cyan-500 outline-none"
            >
              <option value={6}>Last 6 hours</option>
              <option value={24}>Last 24 hours</option>
              <option value={48}>Last 48 hours</option>
              <option value={168}>Last 7 days</option>
            </select>
          </div>
        </div>

        {loadingHistory ? (
          <div className="flex items-center justify-center py-8">
            <div className="w-8 h-8 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
          </div>
        ) : history.length === 0 ? (
          <p className="text-slate-400 text-sm text-center py-8">No history data available yet</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricChart data={history} dataKey="cpu" color="#22d3ee" label="CPU Usage" />
            <MetricChart data={history} dataKey="memory" color="#34d399" label="Memory Usage" />
            <MetricChart data={history} dataKey="disk" color="#a78bfa" label="Disk Usage (/)" />
            {history.some(h => h.disk_mnt !== null) && (
              <MetricChart data={history} dataKey="disk_mnt" color="#f472b6" label="Disk Usage (/mnt)" />
            )}
          </div>
        )}
      </div>

      {/* Badge Embed */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Badge Embed</h2>
        <p className="text-sm text-slate-400 mb-4">Embed this badge in your README, status page, or website to display real-time uptime.</p>

        <div className="space-y-4">
          {/* Type selector */}
          <div className="flex flex-col sm:flex-row gap-4">
            <div>
              <label className="text-sm text-slate-400 block mb-2">Badge Type</label>
              <div className="flex gap-2">
                {(['uptime', 'status'] as const).map(type => (
                  <button
                    key={type}
                    onClick={() => setBadgeType(type)}
                    className={`px-4 py-2 rounded-lg text-sm transition-colors ${
                      badgeType === type
                        ? 'bg-cyan-500/20 border border-cyan-500/50 text-cyan-400'
                        : 'bg-slate-800 border border-slate-700 text-slate-400 hover:bg-slate-700'
                    }`}
                  >
                    {type.charAt(0).toUpperCase() + type.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Preview */}
          <div>
            <label className="text-sm text-slate-400 block mb-2">Preview</label>
            <div className="bg-slate-800 border border-slate-700 rounded-lg p-6 flex items-center justify-center">
              <img
                src={badgeUrl}
                alt={`${badgeType} Badge`}
                className="h-5"
                key={badgeUrl}
              />
            </div>
          </div>

          {/* Markdown */}
          <div>
            <label className="text-sm text-slate-400 block mb-2">Markdown</label>
            <div className="flex gap-2">
              <div className="flex-1 bg-slate-800 border border-slate-700 rounded-lg p-3 font-mono text-sm text-slate-300 overflow-x-auto">
                {markdownEmbed}
              </div>
              <button
                onClick={() => copyToClipboard(markdownEmbed, 'markdown')}
                className="px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white transition-colors flex items-center gap-2"
              >
                {copiedMarkdown ? (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* HTML */}
          <div>
            <label className="text-sm text-slate-400 block mb-2">HTML</label>
            <div className="flex gap-2">
              <div className="flex-1 bg-slate-800 border border-slate-700 rounded-lg p-3 font-mono text-sm text-slate-300 overflow-x-auto">
                {htmlEmbed}
              </div>
              <button
                onClick={() => copyToClipboard(htmlEmbed, 'html')}
                className="px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-400 hover:bg-slate-700 hover:text-white transition-colors flex items-center gap-2"
              >
                {copiedHTML ? (
                  <>
                    <CheckCircle className="w-4 h-4 text-emerald-400" />
                    <span className="text-emerald-400">Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-4 h-4" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="bg-cyan-500/10 border border-cyan-500/30 rounded-lg p-4">
            <p className="text-sm text-cyan-300">
              Tip: Badges update every 5 minutes and show uptime based on the last 30 days of check-ins.
            </p>
          </div>
        </div>
      </div>

      {/* Processes */}
      <ProcessesPanel serverId={Number(serverId)} lastAgentVersion={server?.last_agent_version || null} />

      {/* Probing */}
      <ProbingPanel serverId={Number(serverId)} lastAgentVersion={server?.last_agent_version || null} />

      {/* Cron Checks */}
      <CronChecksPanel serverId={Number(serverId)} />
    </div>
  )
}
