'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Server, AlertCircle, CheckCircle2, Activity, ArrowUpDown, LayoutGrid, List, Lock, TrendingUp } from 'lucide-react'
import { useTheme } from '@/components/ThemeProvider'
import { cn } from '@/lib/utils'

interface ServerData {
  id: string
  name: string
  hostname: string
  ip: string
  status: 'ok' | 'online' | 'warning' | 'critical' | 'offline' | 'maintenance'
  active: boolean
  last_seen: string
  uptime?: number
  uptime_30d?: number
  metrics: {
    cpu_usage?: number
    memory_usage?: number
    disk_usage?: number
    disk_mnt_usage?: number
  }
}

type SortOption = 'name' | 'ip' | 'status' | 'cpu' | 'memory' | 'disk'
type ViewMode = 'tile' | 'list'

export default function DashboardPage() {
  const { theme } = useTheme()
  const isDark = theme === 'dark'
  
  const [servers, setServers] = useState<ServerData[]>([])
  const [loading, setLoading] = useState(true)
  const [plan, setPlan] = useState('hobby')
  const [serverLimit, setServerLimit] = useState(5)
  const [sortBy, setSortBy] = useState<SortOption>('name')
  const [sortDesc, setSortDesc] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('tile')
  const [prefsLoaded, setPrefsLoaded] = useState(false)

  const API_URL = API_BASE

  const getIPv4 = (ip: string) => {
    if (!ip) return ''
    const ipv4Match = ip.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/)
    return ipv4Match ? ipv4Match[1] : ip
  }

  const loadPreferences = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (response.ok) {
        const data = await response.json()
        const prefs = data.user?.preferences?.dashboard || {}
        if (prefs.sortBy) setSortBy(prefs.sortBy)
        if (prefs.sortDesc !== undefined) setSortDesc(prefs.sortDesc)
        if (prefs.viewMode) setViewMode(prefs.viewMode)
      }
    } catch (error) {
      console.error('Failed to load preferences:', error)
    } finally {
      setPrefsLoaded(true)
    }
  }

  const savePreferences = async (prefs: { sortBy?: SortOption; sortDesc?: boolean; viewMode?: ViewMode }) => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      await fetch(`${API_URL}/auth/preferences`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          preferences: {
            dashboard: prefs
          }
        }),
      })
    } catch (error) {
      console.error('Failed to save preferences:', error)
    }
  }

  const handleSortChange = (newSort: SortOption) => {
    setSortBy(newSort)
    if (prefsLoaded) savePreferences({ sortBy: newSort, sortDesc, viewMode })
  }

  const handleSortDirChange = () => {
    const newDir = !sortDesc
    setSortDesc(newDir)
    if (prefsLoaded) savePreferences({ sortBy, sortDesc: newDir, viewMode })
  }

  const handleViewChange = (newView: ViewMode) => {
    setViewMode(newView)
    if (prefsLoaded) savePreferences({ sortBy, sortDesc, viewMode: newView })
  }

  useEffect(() => {
    loadPreferences()
    loadServers()
    const interval = setInterval(loadServers, 30000)
    return () => clearInterval(interval)
  }, [])

  const loadServers = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/servers`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (!response.ok) throw new Error('Failed to load servers')
      
      const data = await response.json()
      setServers(data.servers || [])
      setPlan(data.plan || 'hobby')
      setServerLimit(data.serverLimit || 5)
    } catch (err) {
      console.error('Failed to load servers:', err)
    } finally {
      setLoading(false)
    }
  }

  const activeServers = servers.filter(s => s.active !== false)
  const inactiveServers = servers.filter(s => s.active === false)

  const stats = {
    active: activeServers.length,
    inactive: inactiveServers.length,
    online: activeServers.filter(s => s.status === 'ok' || s.status === 'online').length,
    maintenance: activeServers.filter(s => s.status === 'maintenance').length,
    offline: activeServers.filter(s => s.status === 'offline').length,
    warning: activeServers.filter(s => s.status === 'warning').length,
    critical: activeServers.filter(s => s.status === 'critical').length,
  }

  // Average uptime across active servers that have uptime_30d data
  const serversWithUptime = activeServers.filter(s => s.uptime_30d !== undefined)
  const avgUptime = serversWithUptime.length > 0
    ? serversWithUptime.reduce((sum, s) => sum + (s.uptime_30d ?? 0), 0) / serversWithUptime.length
    : null

  const sortedServers = [...servers].sort((a, b) => {
    let comparison = 0
    
    switch (sortBy) {
      case 'name':
        comparison = (a.name || a.hostname).localeCompare(b.name || b.hostname)
        break
      case 'ip':
        comparison = getIPv4(a.ip).localeCompare(getIPv4(b.ip))
        break
      case 'status':
        const statusOrder = { online: 0, ok: 0, warning: 1, critical: 2, maintenance: 3, offline: 4 }
        comparison = (statusOrder[a.status] || 4) - (statusOrder[b.status] || 4)
        break
      case 'cpu':
        comparison = (a.metrics?.cpu_usage || 0) - (b.metrics?.cpu_usage || 0)
        break
      case 'memory':
        comparison = (a.metrics?.memory_usage || 0) - (b.metrics?.memory_usage || 0)
        break
      case 'disk':
        comparison = (a.metrics?.disk_usage || 0) - (b.metrics?.disk_usage || 0)
        break
    }
    
    return sortDesc ? -comparison : comparison
  })

  // Theme-aware styles
  const cardStyle = cn(
    "rounded-xl p-6 transition-colors",
    isDark 
      ? "bg-slate-900/60 border border-slate-700/50" 
      : "bg-white border border-slate-200 shadow-sm"
  )
  
  const textPrimary = isDark ? "text-white" : "text-slate-900"
  const textSecondary = isDark ? "text-slate-400" : "text-slate-600"
  const textMuted = isDark ? "text-slate-500" : "text-slate-500"
  const progressBg = isDark ? "bg-slate-800" : "bg-slate-200"

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className={cn("text-3xl font-bold mb-2", textPrimary)}>Dashboard</h1>
        <p className={textSecondary}>Monitor all your servers at a glance</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <div className={cardStyle}>
          <div className="flex items-center justify-between mb-2">
            <span className={cn("text-sm", textSecondary)}>Servers</span>
            <Server className={cn("w-5 h-5", textMuted)} />
          </div>
          <div className={cn("text-3xl font-bold", textPrimary)}>
            {stats.active}
            {stats.inactive > 0 && (
              <span className={cn("text-lg font-normal ml-1", textMuted)}>+{stats.inactive}</span>
            )}
          </div>
        </div>

        <div className={cardStyle}>
          <div className="flex items-center justify-between mb-2">
            <span className={cn("text-sm", textSecondary)}>Online</span>
            <CheckCircle2 className="w-5 h-5 text-emerald-500" />
          </div>
          <div className="text-3xl font-bold text-emerald-500">{stats.online}</div>
          <p className={cn("text-xs mt-1", textMuted)}>
            {stats.maintenance > 0 && <span className="text-blue-400">{stats.maintenance} maint · </span>}
            {stats.offline} offline
          </p>
        </div>

        <div className={cardStyle}>
          <div className="flex items-center justify-between mb-2">
            <span className={cn("text-sm", textSecondary)}>Warnings</span>
            <Activity className="w-5 h-5 text-amber-500" />
          </div>
          <div className="text-3xl font-bold text-amber-500">{stats.warning}</div>
        </div>

        <div className={cardStyle}>
          <div className="flex items-center justify-between mb-2">
            <span className={cn("text-sm", textSecondary)}>Critical</span>
            <AlertCircle className="w-5 h-5 text-red-500" />
          </div>
          <div className="text-3xl font-bold text-red-500">{stats.critical}</div>
        </div>

        <div className={cn(cardStyle, "col-span-2 md:col-span-1")}>
          <div className="flex items-center justify-between mb-2">
            <span className={cn("text-sm", textSecondary)}>Avg Uptime</span>
            <TrendingUp className={cn("w-5 h-5", avgUptime === null ? textMuted : avgUptime >= 99 ? 'text-emerald-500' : avgUptime >= 95 ? 'text-amber-500' : 'text-red-500')} />
          </div>
          <div className={cn("text-3xl font-bold",
            avgUptime === null ? textMuted :
            avgUptime >= 99 ? 'text-emerald-500' :
            avgUptime >= 95 ? 'text-amber-500' : 'text-red-500'
          )}>
            {avgUptime !== null ? `${avgUptime.toFixed(1)}%` : '—'}
          </div>
          <p className={cn("text-xs mt-1", textMuted)}>30-day average</p>
        </div>
      </div>

      {/* Server List */}
      <div>
        <div className="flex items-center justify-between mb-4 flex-wrap gap-4">
          <h2 className={cn("text-xl font-semibold", textPrimary)}>Your Servers</h2>
          
          <div className="flex items-center gap-3 flex-wrap">
            {/* Sort dropdown */}
            <div className="flex items-center gap-2">
              <ArrowUpDown className={cn("w-4 h-4", textMuted)} />
              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value as SortOption)}
                className={cn(
                  "px-3 py-2 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500 cursor-pointer",
                  isDark 
                    ? "bg-slate-800/50 border border-slate-700 text-white" 
                    : "bg-white border border-slate-300 text-slate-900"
                )}
              >
                <option value="name">Name</option>
                <option value="ip">IP Address</option>
                <option value="status">Status</option>
                <option value="cpu">CPU</option>
                <option value="memory">Memory</option>
                <option value="disk">Disk</option>
              </select>
              <button
                onClick={handleSortDirChange}
                className={cn(
                  "px-3 py-2 rounded-lg text-sm transition-colors",
                  isDark 
                    ? "bg-slate-800/50 border border-slate-700" 
                    : "bg-white border border-slate-300",
                  sortDesc 
                    ? "text-cyan-500 border-cyan-500/50" 
                    : isDark ? "text-slate-400" : "text-slate-600"
                )}
              >
                {sortDesc ? '↓' : '↑'}
              </button>
            </div>

            {/* View toggle */}
            <div className={cn(
              "flex items-center rounded-lg overflow-hidden border",
              isDark ? "border-slate-700" : "border-slate-300"
            )}>
              <button
                onClick={() => handleViewChange('tile')}
                className={cn(
                  "px-3 py-2 transition-colors",
                  viewMode === 'tile' 
                    ? "bg-cyan-500/20 text-cyan-500" 
                    : isDark 
                      ? "bg-slate-800/50 text-slate-400 hover:text-white" 
                      : "bg-white text-slate-600 hover:text-slate-900"
                )}
              >
                <LayoutGrid className="w-4 h-4" />
              </button>
              <button
                onClick={() => handleViewChange('list')}
                className={cn(
                  "px-3 py-2 transition-colors",
                  viewMode === 'list' 
                    ? "bg-cyan-500/20 text-cyan-500" 
                    : isDark 
                      ? "bg-slate-800/50 text-slate-400 hover:text-white" 
                      : "bg-white text-slate-600 hover:text-slate-900"
                )}
              >
                <List className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {servers.length === 0 ? (
          <div className={cn(cardStyle, "p-12 text-center")}>
            <Server className={cn("w-16 h-16 mx-auto mb-4", isDark ? "text-slate-600" : "text-slate-400")} />
            <h3 className={cn("text-lg font-semibold mb-2", textPrimary)}>No servers yet</h3>
            <p className={cn("mb-6 max-w-md mx-auto", textSecondary)}>
              Install the BoxWatch agent on your first server to start monitoring.
            </p>
            <Link 
              href="/dashboard/settings"
              className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all shadow-lg shadow-cyan-500/20"
            >
              Go to Settings to Get Install Command
            </Link>
          </div>
        ) : viewMode === 'tile' ? (
          /* Tile View */
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {sortedServers.map((server) => (
              <div key={server.id} className="relative">
                {server.active === false && (
                  <div className={cn(
                    "absolute inset-0 backdrop-blur-sm rounded-xl z-10 flex items-center justify-center",
                    isDark ? "bg-slate-950/80" : "bg-white/80"
                  )}>
                    <div className="text-center p-4">
                      <Lock className="w-8 h-8 mx-auto mb-2 text-amber-500/60" />
                      <p className="text-amber-500 font-medium mb-2">Limit Reached</p>
                      <p className={cn("text-sm mb-3", textSecondary)}>
                        Account limited to {serverLimit === 999999 ? '∞' : serverLimit} servers. Delete unused servers to free a slot.
                      </p>
                    </div>
                  </div>
                )}
                <Link 
                  href={server.active !== false ? `/dashboard/servers/${server.id}` : '#'}
                  className={cn(
                    "block rounded-xl p-6 transition-all",
                    isDark 
                      ? "bg-slate-900/60 border border-slate-700/50 hover:border-cyan-500/50" 
                      : "bg-white border border-slate-200 hover:border-cyan-400 shadow-sm hover:shadow-md",
                    server.active === false && "opacity-60"
                  )}
                  onClick={(e) => server.active === false && e.preventDefault()}
                >
                  <div className="flex items-center justify-between mb-2">
                    <h3 className={cn("font-semibold", textPrimary)}>{server.name || server.hostname}</h3>
                    <span className={cn(
                      "px-2 py-1 rounded text-xs font-medium",
                      server.active === false 
                        ? isDark ? "bg-slate-500/20 text-slate-400" : "bg-slate-100 text-slate-500"
                        : server.status === 'ok' || server.status === 'online' 
                          ? "bg-emerald-500/20 text-emerald-600" 
                          : server.status === 'warning' 
                            ? "bg-amber-500/20 text-amber-600" 
                            : server.status === 'critical' 
                              ? "bg-red-500/20 text-red-600"
                              : server.status === 'maintenance'
                                ? "bg-blue-500/20 text-blue-500"
                              : isDark ? "bg-slate-500/20 text-slate-400" : "bg-slate-100 text-slate-500"
                    )}>
                      {server.active === false ? 'inactive' : server.status}
                    </span>
                  </div>
                  {server.ip && (
                    <p className="text-sm text-cyan-500 font-mono mb-1">{getIPv4(server.ip)}</p>
                  )}
                  <p className={cn("text-xs font-mono mb-4", textMuted)}>{server.hostname}</p>
                  
                  {server.active !== false && server.metrics && (
                    <div className="space-y-2">
                      {server.metrics.cpu_usage !== undefined && (
                        <div className="flex items-center gap-2">
                          <span className={cn("text-xs w-12", textMuted)}>CPU</span>
                          <div className={cn("flex-1 h-2 rounded-full overflow-hidden", progressBg)}>
                            <div 
                              className={cn("h-full transition-all", 
                                server.metrics.cpu_usage < 60 ? 'bg-emerald-500' :
                                server.metrics.cpu_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                              )}
                              style={{ width: `${server.metrics.cpu_usage}%` }}
                            />
                          </div>
                          <span className={cn("text-xs w-10 text-right", textSecondary)}>{Math.round(server.metrics.cpu_usage)}%</span>
                        </div>
                      )}
                      {server.metrics.memory_usage !== undefined && (
                        <div className="flex items-center gap-2">
                          <span className={cn("text-xs w-12", textMuted)}>MEM</span>
                          <div className={cn("flex-1 h-2 rounded-full overflow-hidden", progressBg)}>
                            <div 
                              className={cn("h-full transition-all",
                                server.metrics.memory_usage < 60 ? 'bg-emerald-500' :
                                server.metrics.memory_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                              )}
                              style={{ width: `${server.metrics.memory_usage}%` }}
                            />
                          </div>
                          <span className={cn("text-xs w-10 text-right", textSecondary)}>{Math.round(server.metrics.memory_usage)}%</span>
                        </div>
                      )}
                      {server.metrics.disk_usage !== undefined && (
                        <div className="flex items-center gap-2">
                          <span className={cn("text-xs w-12", textMuted)}>/</span>
                          <div className={cn("flex-1 h-2 rounded-full overflow-hidden", progressBg)}>
                            <div 
                              className={cn("h-full transition-all",
                                server.metrics.disk_usage < 60 ? 'bg-emerald-500' :
                                server.metrics.disk_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                              )}
                              style={{ width: `${server.metrics.disk_usage}%` }}
                            />
                          </div>
                          <span className={cn("text-xs w-10 text-right", textSecondary)}>{Math.round(server.metrics.disk_usage)}%</span>
                        </div>
                      )}
                      {server.metrics.disk_mnt_usage !== undefined && (
                        <div className="flex items-center gap-2">
                          <span className={cn("text-xs w-12", textMuted)}>/mnt</span>
                          <div className={cn("flex-1 h-2 rounded-full overflow-hidden", progressBg)}>
                            <div 
                              className={cn("h-full transition-all",
                                server.metrics.disk_mnt_usage < 60 ? 'bg-emerald-500' :
                                server.metrics.disk_mnt_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                              )}
                              style={{ width: `${server.metrics.disk_mnt_usage}%` }}
                            />
                          </div>
                          <span className={cn("text-xs w-10 text-right", textSecondary)}>{Math.round(server.metrics.disk_mnt_usage)}%</span>
                        </div>
                      )}
                    </div>
                  )}
                  {server.active !== false && (server.uptime_30d !== undefined || server.uptime !== undefined) && (
                    <div className={cn("mt-3 pt-3 border-t", isDark ? "border-slate-700/50" : "border-slate-200")}>
                      <div className="flex items-center justify-between">
                        <span className={cn("text-xs", textMuted)}>Uptime (30d)</span>
                        <span className={cn("text-sm font-medium", (() => {
                          const val = server.uptime_30d ?? server.uptime
                          if (val === undefined) return textMuted
                          return val >= 99 ? 'text-emerald-500' : val >= 95 ? 'text-amber-500' : 'text-red-500'
                        })())}>
                          {(() => {
                            const val = server.uptime_30d ?? server.uptime
                            return val !== undefined ? `${val.toFixed(1)}%` : '—'
                          })()}
                        </span>
                      </div>
                    </div>
                  )}
                </Link>
              </div>
            ))}
          </div>
        ) : (
          /* List View */
          <div className={cn(
            "rounded-xl overflow-hidden",
            isDark 
              ? "bg-slate-900/60 border border-slate-700/50" 
              : "bg-white border border-slate-200 shadow-sm"
          )}>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className={cn("border-b", isDark ? "border-slate-700/50" : "border-slate-200")}>
                    <th className={cn("text-left px-6 py-3 text-xs font-medium uppercase", textSecondary)}>Server</th>
                    <th className={cn("text-left px-6 py-3 text-xs font-medium uppercase", textSecondary)}>IP</th>
                    <th className={cn("text-left px-6 py-3 text-xs font-medium uppercase", textSecondary)}>Status</th>
                    <th className={cn("text-left px-6 py-3 text-xs font-medium uppercase", textSecondary)}>Uptime</th>
                    <th className={cn("text-left px-6 py-3 text-xs font-medium uppercase", textSecondary)}>CPU</th>
                    <th className={cn("text-left px-6 py-3 text-xs font-medium uppercase", textSecondary)}>Memory</th>
                    <th className={cn("text-left px-6 py-3 text-xs font-medium uppercase", textSecondary)}>Disk</th>
                  </tr>
                </thead>
                <tbody className={cn("divide-y", isDark ? "divide-slate-700/50" : "divide-slate-200")}>
                  {sortedServers.map((server) => (
                    <tr 
                      key={server.id} 
                      className={cn(
                        server.active !== false 
                          ? isDark ? "hover:bg-slate-800/30 cursor-pointer" : "hover:bg-slate-50 cursor-pointer"
                          : "opacity-50"
                      )}
                      onClick={() => server.active !== false && (window.location.href = `/dashboard/servers/${server.id}`)}
                    >
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          {server.active === false && <Lock className="w-4 h-4 text-amber-500" />}
                          <div>
                            <div className={cn("font-medium", textPrimary)}>{server.name || server.hostname}</div>
                            <div className={cn("text-xs font-mono", textMuted)}>{server.hostname}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="text-sm text-cyan-500 font-mono">{getIPv4(server.ip) || '-'}</span>
                      </td>
                      <td className="px-6 py-4">
                        <span className={cn(
                          "px-2 py-1 rounded text-xs font-medium",
                          server.active === false 
                            ? isDark ? "bg-slate-500/20 text-slate-400" : "bg-slate-100 text-slate-500"
                            : server.status === 'ok' || server.status === 'online' 
                              ? "bg-emerald-500/20 text-emerald-600" 
                              : server.status === 'warning' 
                                ? "bg-amber-500/20 text-amber-600" 
                                : server.status === 'critical' 
                                  ? "bg-red-500/20 text-red-600"
                                  : server.status === 'maintenance'
                                    ? "bg-blue-500/20 text-blue-500"
                                  : isDark ? "bg-slate-500/20 text-slate-400" : "bg-slate-100 text-slate-500"
                        )}>
                          {server.active === false ? 'inactive' : server.status}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        {server.active !== false && (server.uptime_30d !== undefined || server.uptime !== undefined) ? (
                          <span className={cn("text-sm font-medium", (() => {
                            const val = server.uptime_30d ?? server.uptime
                            if (val === undefined) return textMuted
                            return val >= 99 ? 'text-emerald-500' : val >= 95 ? 'text-amber-500' : 'text-red-500'
                          })())}>
                            {(() => {
                              const val = server.uptime_30d ?? server.uptime
                              return val !== undefined ? `${val.toFixed(1)}%` : '—'
                            })()}
                          </span>
                        ) : <span className={textMuted}>-</span>}
                      </td>
                      <td className="px-6 py-4">
                        {server.active !== false && server.metrics?.cpu_usage !== undefined ? (
                          <div className="flex items-center gap-2">
                            <div className={cn("w-16 h-2 rounded-full overflow-hidden", progressBg)}>
                              <div 
                                className={cn("h-full",
                                  server.metrics.cpu_usage < 60 ? 'bg-emerald-500' :
                                  server.metrics.cpu_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                                )}
                                style={{ width: `${server.metrics.cpu_usage}%` }}
                              />
                            </div>
                            <span className={cn("text-xs", textSecondary)}>{Math.round(server.metrics.cpu_usage)}%</span>
                          </div>
                        ) : <span className={textMuted}>-</span>}
                      </td>
                      <td className="px-6 py-4">
                        {server.active !== false && server.metrics?.memory_usage !== undefined ? (
                          <div className="flex items-center gap-2">
                            <div className={cn("w-16 h-2 rounded-full overflow-hidden", progressBg)}>
                              <div 
                                className={cn("h-full",
                                  server.metrics.memory_usage < 60 ? 'bg-emerald-500' :
                                  server.metrics.memory_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                                )}
                                style={{ width: `${server.metrics.memory_usage}%` }}
                              />
                            </div>
                            <span className={cn("text-xs", textSecondary)}>{Math.round(server.metrics.memory_usage)}%</span>
                          </div>
                        ) : <span className={textMuted}>-</span>}
                      </td>
                      <td className="px-6 py-4">
                        {server.active !== false && server.metrics?.disk_usage !== undefined ? (
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className={cn("text-xs w-8", textMuted)}>/</span>
                              <div className={cn("w-12 h-2 rounded-full overflow-hidden", progressBg)}>
                                <div 
                                  className={cn("h-full",
                                    server.metrics.disk_usage < 60 ? 'bg-emerald-500' :
                                    server.metrics.disk_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                                  )}
                                  style={{ width: `${server.metrics.disk_usage}%` }}
                                />
                              </div>
                              <span className={cn("text-xs", textSecondary)}>{Math.round(server.metrics.disk_usage)}%</span>
                            </div>
                            {server.metrics.disk_mnt_usage !== undefined && (
                              <div className="flex items-center gap-2">
                                <span className={cn("text-xs w-8", textMuted)}>/mnt</span>
                                <div className={cn("w-12 h-2 rounded-full overflow-hidden", progressBg)}>
                                  <div 
                                    className={cn("h-full",
                                      server.metrics.disk_mnt_usage < 60 ? 'bg-emerald-500' :
                                      server.metrics.disk_mnt_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                                    )}
                                    style={{ width: `${server.metrics.disk_mnt_usage}%` }}
                                  />
                                </div>
                                <span className={cn("text-xs", textSecondary)}>{Math.round(server.metrics.disk_mnt_usage)}%</span>
                              </div>
                            )}
                          </div>
                        ) : <span className={textMuted}>-</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
