'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Search, Server, ArrowUpDown, LayoutGrid, List } from 'lucide-react'
import { authGet, authPatch } from '@/lib/auth'

const API_URL = API_BASE

interface GroupInfo {
  id: number
  name: string
}

interface ServerData {
  id: string
  name: string
  hostname: string
  ip: string
  status: 'ok' | 'online' | 'warning' | 'critical' | 'offline'
  active: boolean
  last_seen: string
  uptime?: number
  uptime_30d?: number
  group_id?: number | null
  group_name?: string | null
  metrics: {
    cpu_usage?: number
    memory_usage?: number
    disk_usage?: number
    disk_mnt_usage?: number
  }
}

type SortOption = 'name' | 'status' | 'cpu' | 'memory' | 'disk' | 'last_seen'

interface ServersResponse {
  servers: ServerData[]
  plan: string
  serverLimit: number
  activeCount: number
}

type ViewMode = 'tile' | 'list'

export default function ServersPage() {
  const [servers, setServers] = useState<ServerData[]>([])
  const [groups, setGroups] = useState<GroupInfo[]>([])
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [plan, setPlan] = useState('hobby')
  const [serverLimit, setServerLimit] = useState(5)
  const [sortBy, setSortBy] = useState<SortOption>('name')
  const [sortDesc, setSortDesc] = useState(false)
  const [viewMode, setViewMode] = useState<ViewMode>('tile')
  const [prefsLoaded, setPrefsLoaded] = useState(false)

  // Load user preferences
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
        const prefs = data.user?.preferences?.servers || {}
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

  // Save preferences (debounced)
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
            servers: prefs
          }
        }),
      })
    } catch (error) {
      console.error('Failed to save preferences:', error)
    }
  }

  // Handlers that also save preferences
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
    loadGroups()
    const interval = setInterval(loadServers, 30000)
    return () => clearInterval(interval)
  }, [])

  const loadGroups = async () => {
    try {
      const data = await authGet(`${API_URL}/groups`)
      setGroups(data.groups || data || [])
    } catch {
      // groups endpoint may not exist yet
    }
  }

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

      const data: ServersResponse = await response.json()
      setServers(data.servers || [])
      setPlan(data.plan || 'hobby')
      setServerLimit(data.serverLimit || 5)
    } catch (error) {
      console.error('Failed to load servers:', error)
    } finally {
      setLoading(false)
    }
  }

  const changeServerGroup = async (serverId: string, groupId: string) => {
    try {
      await authPatch(`${API_URL}/servers/${serverId}`, {
        group_id: groupId ? parseInt(groupId) : null
      })
      // Update local state
      setServers(prev => prev.map(s =>
        s.id === serverId
          ? { ...s, group_id: groupId ? parseInt(groupId) : null, group_name: groups.find(g => g.id === parseInt(groupId))?.name || null }
          : s
      ))
    } catch (err: any) {
      alert(err.message || 'Failed to update server group')
    }
  }

  // Extract IPv4 from IP string (handles IPv6 mapped IPv4 like ::ffff:192.168.1.1)
  const getIPv4 = (ip: string) => {
    if (!ip) return ''
    // Check for IPv6-mapped IPv4 (::ffff:x.x.x.x)
    const ipv4Match = ip.match(/(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})/)
    return ipv4Match ? ipv4Match[1] : ip
  }

  const filteredServers = servers.filter(
    (server) =>
      server.name?.toLowerCase().includes(search.toLowerCase()) ||
      server.hostname?.toLowerCase().includes(search.toLowerCase()) ||
      getIPv4(server.ip)?.includes(search)
  )

  const sortedServers = [...filteredServers].sort((a, b) => {
    let comparison = 0

    switch (sortBy) {
      case 'name':
        comparison = (a.name || a.hostname).localeCompare(b.name || b.hostname)
        break
      case 'status':
        const statusOrder: Record<string, number> = { online: 0, ok: 0, warning: 1, critical: 2, offline: 3 }
        comparison = (statusOrder[a.status] ?? 4) - (statusOrder[b.status] ?? 4)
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
      case 'last_seen':
        comparison = new Date(b.last_seen || 0).getTime() - new Date(a.last_seen || 0).getTime()
        break
    }

    return sortDesc ? -comparison : comparison
  })

  // Group servers by group_name
  const groupedServers = sortedServers.reduce<Record<string, ServerData[]>>((acc, server) => {
    const groupKey = server.group_name || 'Ungrouped'
    if (!acc[groupKey]) acc[groupKey] = []
    acc[groupKey].push(server)
    return acc
  }, {})

  // Sort group keys: named groups first, then Ungrouped
  const groupKeys = Object.keys(groupedServers).sort((a, b) => {
    if (a === 'Ungrouped') return 1
    if (b === 'Ungrouped') return -1
    return a.localeCompare(b)
  })

  const getServerUptime = (server: ServerData): number | undefined => {
    return server.uptime_30d ?? server.uptime
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  const renderServerCard = (server: ServerData) => {
    const uptimeVal = getServerUptime(server)
    return (
      <div key={server.id} className="relative">
        {server.active === false && (
          <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-sm rounded-xl z-10 flex items-center justify-center">
            <div className="text-center p-4">
              <p className="text-amber-400 font-medium mb-2">Limit Reached</p>
              <p className="text-slate-400 text-sm mb-3">
                Account limited to {serverLimit === 999999 ? '∞' : serverLimit} servers. Delete unused servers to free a slot.
              </p>
            </div>
          </div>
        )}
        <Link
          href={server.active !== false ? `/dashboard/servers/${server.id}` : '#'}
          className={`block bg-slate-900/60 border rounded-xl p-6 transition-all ${
            server.active !== false
              ? 'border-slate-700/50 hover:border-cyan-500/50'
              : 'border-slate-700/30 opacity-60'
          }`}
          onClick={(e) => server.active === false && e.preventDefault()}
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-semibold text-white">{server.name || server.hostname}</h3>
            <div className="flex items-center gap-2">
              {uptimeVal !== undefined && server.active !== false && (
                <span className={`text-xs font-medium ${
                  uptimeVal >= 99 ? 'text-emerald-400' :
                  uptimeVal >= 95 ? 'text-amber-400' : 'text-red-400'
                }`}>
                  {uptimeVal.toFixed(1)}%
                </span>
              )}
              <span className={`px-2 py-1 rounded text-xs font-medium ${
                server.active === false ? 'bg-slate-500/20 text-slate-400' :
                server.status === 'ok' ? 'bg-emerald-500/20 text-emerald-400' :
                server.status === 'warning' ? 'bg-amber-500/20 text-amber-400' :
                server.status === 'critical' ? 'bg-red-500/20 text-red-400' :
                server.status === 'online' ? 'bg-emerald-500/20 text-emerald-400' :
                'bg-slate-500/20 text-slate-400'
              }`}>
                {server.active === false ? 'inactive' : server.status}
              </span>
            </div>
          </div>
          {server.ip && (
            <p className="text-sm text-cyan-400 font-mono mb-1">{getIPv4(server.ip)}</p>
          )}
          <p className="text-xs text-slate-500 font-mono mb-4">{server.hostname}</p>

          {server.active !== false && server.metrics && (
            <div className="space-y-2">
              {server.metrics.cpu_usage !== undefined && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 w-12">CPU</span>
                  <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        server.metrics.cpu_usage < 60 ? 'bg-emerald-500' :
                        server.metrics.cpu_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                      }`}
                      style={{ width: `${server.metrics.cpu_usage}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-400 w-10 text-right">{Math.round(server.metrics.cpu_usage)}%</span>
                </div>
              )}
              {server.metrics.memory_usage !== undefined && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 w-12">MEM</span>
                  <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        server.metrics.memory_usage < 60 ? 'bg-emerald-500' :
                        server.metrics.memory_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                      }`}
                      style={{ width: `${server.metrics.memory_usage}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-400 w-10 text-right">{Math.round(server.metrics.memory_usage)}%</span>
                </div>
              )}
              {server.metrics.disk_usage !== undefined && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 w-12">/</span>
                  <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        server.metrics.disk_usage < 60 ? 'bg-emerald-500' :
                        server.metrics.disk_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                      }`}
                      style={{ width: `${server.metrics.disk_usage}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-400 w-10 text-right">{Math.round(server.metrics.disk_usage)}%</span>
                </div>
              )}
              {server.metrics.disk_mnt_usage !== undefined && (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 w-12">/mnt</span>
                  <div className="flex-1 h-2 bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        server.metrics.disk_mnt_usage < 60 ? 'bg-emerald-500' :
                        server.metrics.disk_mnt_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                      }`}
                      style={{ width: `${server.metrics.disk_mnt_usage}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-400 w-10 text-right">{Math.round(server.metrics.disk_mnt_usage)}%</span>
                </div>
              )}
            </div>
          )}
        </Link>
        {/* Group assignment dropdown */}
        {server.active !== false && groups.length > 0 && (
          <div className="mt-2" onClick={(e) => e.stopPropagation()}>
            <select
              value={server.group_id ?? ''}
              onChange={(e) => changeServerGroup(server.id, e.target.value)}
              className="w-full px-3 py-1.5 bg-slate-800/50 border border-slate-700 rounded-lg text-xs text-slate-400 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
            >
              <option value="">No group</option>
              {groups.map(g => (
                <option key={g.id} value={String(g.id)}>{g.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white mb-2">Servers</h1>
          <p className="text-slate-400">Manage and monitor all your servers</p>
        </div>
        <Link
          href="/dashboard/compare"
          className="px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700 hover:text-white transition-colors text-sm font-medium"
        >
          Compare Servers
        </Link>
      </div>

      {/* Search and Sort */}
      <div className="flex items-center gap-4 flex-wrap">
        <div className="relative flex-1 min-w-[200px] max-w-md">
          <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search servers..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
          />
        </div>

        {/* Sort dropdown */}
        <div className="flex items-center gap-2">
          <ArrowUpDown className="w-4 h-4 text-slate-500" />
          <select
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value as SortOption)}
            className="px-3 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none cursor-pointer"
          >
            <option value="name">Name</option>
            <option value="status">Status</option>
            <option value="cpu">CPU Usage</option>
            <option value="memory">Memory Usage</option>
            <option value="disk">Disk Usage</option>
            <option value="last_seen">Last Seen</option>
          </select>
          <button
            onClick={handleSortDirChange}
            className={`px-3 py-2.5 bg-slate-800/50 border border-slate-700 rounded-lg text-sm transition-colors ${
              sortDesc ? 'text-cyan-400 border-cyan-500/50' : 'text-slate-400'
            }`}
            title={sortDesc ? 'Descending' : 'Ascending'}
          >
            {sortDesc ? '\u2193' : '\u2191'}
          </button>
        </div>

        {/* View toggle */}
        <div className="flex items-center border border-slate-700 rounded-lg overflow-hidden">
          <button
            onClick={() => handleViewChange('tile')}
            className={`px-3 py-2.5 flex items-center gap-1 transition-colors ${
              viewMode === 'tile'
                ? 'bg-cyan-500/20 text-cyan-400'
                : 'bg-slate-800/50 text-slate-400 hover:text-white'
            }`}
            title="Tile view"
          >
            <LayoutGrid className="w-4 h-4" />
          </button>
          <button
            onClick={() => handleViewChange('list')}
            className={`px-3 py-2.5 flex items-center gap-1 transition-colors ${
              viewMode === 'list'
                ? 'bg-cyan-500/20 text-cyan-400'
                : 'bg-slate-800/50 text-slate-400 hover:text-white'
            }`}
            title="List view"
          >
            <List className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Server Grid */}
      {sortedServers.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-12 text-center">
          <Server className="w-16 h-16 mx-auto mb-4 text-slate-600" />
          <h3 className="text-lg font-semibold text-white mb-2">
            {servers.length === 0 ? 'No servers yet' : 'No servers match your search'}
          </h3>
          {servers.length === 0 && (
            <>
              <p className="text-slate-400 mb-6 max-w-md mx-auto">
                Install the BoxWatch agent on your first server to start monitoring.
              </p>
              <Link
                href="/dashboard/settings"
                className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all"
              >
                Go to Settings to Get Install Command
              </Link>
              <p className="text-slate-500 text-sm mt-3">
                Your personalized install command with API key is on the Settings page.
              </p>
            </>
          )}
        </div>
      ) : viewMode === 'tile' ? (
        /* Tile View - Grouped */
        <div className="space-y-8">
          {groupKeys.map(groupName => (
            <div key={groupName}>
              <h2 className="text-lg font-semibold text-slate-300 mb-4 flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${groupName === 'Ungrouped' ? 'bg-slate-500' : 'bg-cyan-400'}`} />
                {groupName}
                <span className="text-sm font-normal text-slate-500">({groupedServers[groupName].length})</span>
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {groupedServers[groupName].map(renderServerCard)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* List View */
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">Server</th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">IP</th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">Status</th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">Uptime</th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">CPU</th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">Memory</th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">Disk</th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase tracking-wider">Group</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {sortedServers.map((server) => {
                const uptimeVal = getServerUptime(server)
                return (
                  <tr
                    key={server.id}
                    className={`${server.active !== false ? 'hover:bg-slate-800/30 cursor-pointer' : 'opacity-50'}`}
                    onClick={() => server.active !== false && (window.location.href = `/dashboard/servers/${server.id}`)}
                  >
                    <td className="px-6 py-4">
                      <div>
                        <div className="font-medium text-white">{server.name || server.hostname}</div>
                        <div className="text-xs text-slate-500 font-mono">{server.hostname}</div>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="text-sm text-cyan-400 font-mono">{getIPv4(server.ip) || '-'}</span>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`px-2 py-1 rounded text-xs font-medium ${
                        server.active === false ? 'bg-slate-500/20 text-slate-400' :
                        server.status === 'ok' ? 'bg-emerald-500/20 text-emerald-400' :
                        server.status === 'warning' ? 'bg-amber-500/20 text-amber-400' :
                        server.status === 'critical' ? 'bg-red-500/20 text-red-400' :
                        server.status === 'online' ? 'bg-emerald-500/20 text-emerald-400' :
                        'bg-slate-500/20 text-slate-400'
                      }`}>
                        {server.active === false ? 'inactive' : server.status}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {server.active !== false && uptimeVal !== undefined ? (
                        <span className={`text-sm font-medium ${
                          uptimeVal >= 99 ? 'text-emerald-400' :
                          uptimeVal >= 95 ? 'text-amber-400' : 'text-red-400'
                        }`}>
                          {uptimeVal.toFixed(1)}%
                        </span>
                      ) : <span className="text-slate-500">-</span>}
                    </td>
                    <td className="px-6 py-4">
                      {server.active !== false && server.metrics?.cpu_usage !== undefined ? (
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-2 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                server.metrics.cpu_usage < 60 ? 'bg-emerald-500' :
                                server.metrics.cpu_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                              }`}
                              style={{ width: `${server.metrics.cpu_usage}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-400">{Math.round(server.metrics.cpu_usage)}%</span>
                        </div>
                      ) : <span className="text-slate-500">-</span>}
                    </td>
                    <td className="px-6 py-4">
                      {server.active !== false && server.metrics?.memory_usage !== undefined ? (
                        <div className="flex items-center gap-2">
                          <div className="w-16 h-2 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                server.metrics.memory_usage < 60 ? 'bg-emerald-500' :
                                server.metrics.memory_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                              }`}
                              style={{ width: `${server.metrics.memory_usage}%` }}
                            />
                          </div>
                          <span className="text-xs text-slate-400">{Math.round(server.metrics.memory_usage)}%</span>
                        </div>
                      ) : <span className="text-slate-500">-</span>}
                    </td>
                    <td className="px-6 py-4">
                      {server.active !== false && server.metrics?.disk_usage !== undefined ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-slate-500 w-8">/</span>
                            <div className="w-12 h-2 bg-slate-800 rounded-full overflow-hidden">
                              <div
                                className={`h-full ${
                                  server.metrics.disk_usage < 60 ? 'bg-emerald-500' :
                                  server.metrics.disk_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                                }`}
                                style={{ width: `${server.metrics.disk_usage}%` }}
                              />
                            </div>
                            <span className="text-xs text-slate-400">{Math.round(server.metrics.disk_usage)}%</span>
                          </div>
                          {server.metrics.disk_mnt_usage !== undefined && (
                            <div className="flex items-center gap-2">
                              <span className="text-xs text-slate-500 w-8">/mnt</span>
                              <div className="w-12 h-2 bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className={`h-full ${
                                    server.metrics.disk_mnt_usage < 60 ? 'bg-emerald-500' :
                                    server.metrics.disk_mnt_usage < 80 ? 'bg-amber-500' : 'bg-red-500'
                                  }`}
                                  style={{ width: `${server.metrics.disk_mnt_usage}%` }}
                                />
                              </div>
                              <span className="text-xs text-slate-400">{Math.round(server.metrics.disk_mnt_usage)}%</span>
                            </div>
                          )}
                        </div>
                      ) : <span className="text-slate-500">-</span>}
                    </td>
                    <td className="px-6 py-4" onClick={(e) => e.stopPropagation()}>
                      {server.active !== false && groups.length > 0 ? (
                        <select
                          value={server.group_id ?? ''}
                          onChange={(e) => changeServerGroup(server.id, e.target.value)}
                          className="px-2 py-1 bg-slate-800 border border-slate-700 rounded text-xs text-slate-400 focus:border-cyan-500 outline-none"
                        >
                          <option value="">None</option>
                          {groups.map(g => (
                            <option key={g.id} value={String(g.id)}>{g.name}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs text-slate-500">{server.group_name || '-'}</span>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
