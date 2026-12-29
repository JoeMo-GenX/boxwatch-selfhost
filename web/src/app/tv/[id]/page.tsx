'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState, useRef } from 'react'
import { useParams, useSearchParams } from 'next/navigation'
import { Cpu, Activity, HardDrive, Gauge, Server as ServerIcon, Clock, Wifi, Globe } from 'lucide-react'

interface Server {
  id: string
  name: string
  hostname: string
  ip: string
  status: string
  last_seen: string
  metrics: {
    cpu: number
    memory: number
    disk: number
    disk_mnt?: number
    load_1m: number
    load_5m: number
    load_15m: number
    uptime: number
    network_in: number
    network_out: number
  }
}

interface Layout {
  servers?: string[]
  columns?: number
  metrics?: string[]
  refreshInterval?: number
  viewMode?: 'grid' | 'list'
  sortBy?: 'name' | 'ip' | 'status' | 'cpu' | 'memory' | 'disk'
  offlinePosition?: 'top' | 'bottom'
}

interface Dashboard {
  id: string
  name: string
  layout: Layout
}

const METRIC_CONFIG = {
  cpu: { label: 'CPU', icon: Cpu, color: 'bg-cyan-500' },
  memory: { label: 'Memory', icon: Activity, color: 'bg-emerald-500' },
  disk: { label: 'Disk', icon: HardDrive, color: 'bg-purple-500' },
  load: { label: 'Load', icon: Gauge, color: 'bg-amber-500' },
}

export default function TVDashboardPage() {
  const params = useParams()
  const searchParams = useSearchParams()
  const dashboardId = params.id as string
  const key = searchParams.get('key')
  
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [servers, setServers] = useState<Server[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null)
  const intervalRef = useRef<NodeJS.Timeout | null>(null)

  const API_URL = API_BASE

  useEffect(() => {
    if (!key) {
      setError('Missing key parameter')
      setLoading(false)
      return
    }

    loadDashboard()
    
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
    }
  }, [dashboardId, key])

  const loadDashboard = async () => {
    try {
      const response = await fetch(`${API_URL}/tv/${dashboardId}?key=${key}`)
      
      if (!response.ok) throw new Error('Failed to load dashboard')
      
      const data = await response.json()
      setDashboard(data.dashboard)
      setServers(data.servers || [])
      setLastUpdate(new Date())
      setError('')
      
      // Set up refresh interval based on layout settings
      const refreshMs = (data.dashboard?.layout?.refreshInterval || 30) * 1000
      
      if (intervalRef.current) {
        clearInterval(intervalRef.current)
      }
      
      intervalRef.current = setInterval(loadDashboard, refreshMs)
    } catch (err) {
      setError('Failed to load dashboard')
    } finally {
      setLoading(false)
    }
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

  const formatUptime = (seconds: number) => {
    if (!seconds) return '0m'
    const days = Math.floor(seconds / 86400)
    const hours = Math.floor((seconds % 86400) / 3600)
    const mins = Math.floor((seconds % 3600) / 60)
    
    if (days > 0) return `${days}d ${hours}h`
    if (hours > 0) return `${hours}h ${mins}m`
    return `${mins}m`
  }

  const formatBytes = (bytes: number) => {
    if (!bytes || bytes === 0) return '0 B'
    const k = 1024
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'online': return 'bg-emerald-500'
      case 'ok': return 'bg-emerald-500'
      case 'warning': return 'bg-yellow-500'
      case 'critical': return 'bg-red-500'
      case 'offline': return 'bg-red-500'
      default: return 'bg-slate-500'
    }
  }

  const getMetricBarColor = (value: number) => {
    if (value >= 90) return 'bg-red-500'
    if (value >= 70) return 'bg-yellow-500'
    return 'bg-cyan-500'
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin mx-auto mb-4"></div>
          <div className="text-xl">Loading dashboard...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center">
        <div className="text-center">
          <div className="text-4xl mb-4">⚠️</div>
          <div className="text-xl mb-2">{error}</div>
          <div className="text-sm text-gray-500">Check the dashboard key and try again</div>
        </div>
      </div>
    )
  }

  const layout = dashboard?.layout || {}
  const columns = layout.columns || 3
  const displayMetrics = layout.metrics || ['cpu', 'memory', 'disk']
  const refreshInterval = layout.refreshInterval || 30
  const viewMode = layout.viewMode || 'grid'
  const sortBy = layout.sortBy || 'name'
  const offlinePosition = layout.offlinePosition || 'bottom'
  
  const onlineServers = servers.filter(s => s.status !== 'offline')
  const offlineServers = servers.filter(s => s.status === 'offline')
  
  // Sort function
  const sortServers = (serverList: Server[]) => {
    return [...serverList].sort((a, b) => {
      switch (sortBy) {
        case 'ip':
          // Sort IPs numerically by converting octets
          const ipA = (a.ip || '0.0.0.0').split('.').map(n => parseInt(n) || 0)
          const ipB = (b.ip || '0.0.0.0').split('.').map(n => parseInt(n) || 0)
          for (let i = 0; i < 4; i++) {
            if (ipA[i] !== ipB[i]) return ipA[i] - ipB[i]
          }
          return 0
        case 'status':
          return (a.status || '').localeCompare(b.status || '')
        case 'cpu':
          return (b.metrics?.cpu || 0) - (a.metrics?.cpu || 0)
        case 'memory':
          return (b.metrics?.memory || 0) - (a.metrics?.memory || 0)
        case 'disk':
          return (b.metrics?.disk || 0) - (a.metrics?.disk || 0)
        case 'name':
        default:
          return (a.name || a.hostname || '').localeCompare(b.name || b.hostname || '')
      }
    })
  }
  
  // Combine servers based on offline position
  const sortedOnline = sortServers(onlineServers)
  const sortedOffline = sortServers(offlineServers)
  const sortedServers = offlinePosition === 'top' 
    ? [...sortedOffline, ...sortedOnline]
    : [...sortedOnline, ...sortedOffline]
  
  // Force specific column count on all screen sizes
  const gridCols = {
    2: 'grid-cols-1 sm:grid-cols-2',
    3: 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3',
    4: 'grid-cols-2 lg:grid-cols-4',
    5: 'grid-cols-2 lg:grid-cols-5',
  }[columns] || 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'

  return (
    <div className="min-h-screen bg-black text-white p-6">
      {/* Header */}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <ServerIcon className="w-8 h-8 text-cyan-400" />
            <div>
              <h1 className="text-3xl font-bold">{dashboard?.name || 'BoxWatch'}</h1>
              <p className="text-gray-500 text-sm">
                Last updated: {lastUpdate ? formatTimeAgo(lastUpdate.toISOString()) : '-'}
              </p>
            </div>
          </div>
          <div className="text-right flex items-center gap-6">
            {/* Online count */}
            <div className="text-center">
              <div className="text-3xl font-bold text-emerald-400">{onlineServers.length}</div>
              <div className="text-xs text-emerald-500/70 font-medium uppercase tracking-wide">Online</div>
            </div>
            {/* Offline count */}
            {offlineServers.length > 0 && (
              <div className="text-center">
                <div className="text-3xl font-bold text-red-400">{offlineServers.length}</div>
                <div className="text-xs text-red-500/70 font-medium uppercase tracking-wide">Offline</div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Server Grid View */}
      {viewMode === 'grid' && (
        <div className={`grid ${gridCols} gap-4`}>
          {sortedServers.map((server) => {
            const isOnline = server.status !== 'offline'
            
            return (
              <div 
                key={server.id} 
                className={`bg-gray-900/80 border rounded-xl p-5 transition-all ${
                  isOnline ? 'border-emerald-500/30' : 'border-red-500/30 opacity-60'
                }`}
              >
                {/* Header with prominent status */}
                <div className="flex items-center justify-between mb-4">
                  <div className="flex-1 min-w-0 pr-2">
                    <h3 className="font-semibold text-lg truncate text-white">
                      {server.name}
                    </h3>
                    <p className="text-sm text-gray-500 truncate">
                      {server.hostname}
                    </p>
                  </div>
                  <div className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide ${
                    isOnline 
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/50' 
                      : 'bg-red-500/20 text-red-400 border border-red-500/50'
                  }`}>
                    {isOnline ? 'Online' : 'Offline'}
                  </div>
                </div>

                {/* Metrics */}
                {isOnline && (
                  <div className="space-y-3">
                    {displayMetrics.includes('ip') && server.ip && (
                      <div>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2">
                            <Globe className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">IP</span>
                          </div>
                          <span className="text-cyan-400 font-mono text-sm">
                            {server.ip}
                          </span>
                        </div>
                      </div>
                    )}

                    {displayMetrics.includes('cpu') && (
                      <div>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <div className="flex items-center gap-2">
                            <Cpu className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">CPU</span>
                          </div>
                          <span className="text-white font-medium">
                            {server.metrics.cpu?.toFixed(1) ?? 0}%
                          </span>
                        </div>
                        <div className="w-full bg-gray-800 rounded-full h-2.5">
                          <div
                            className={`${getMetricBarColor(server.metrics.cpu ?? 0)} h-2.5 rounded-full transition-all duration-500`}
                            style={{ width: `${Math.min(server.metrics.cpu ?? 0, 100)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {displayMetrics.includes('memory') && (
                      <div>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <div className="flex items-center gap-2">
                            <Activity className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">Memory</span>
                          </div>
                          <span className="text-white font-medium">
                            {server.metrics.memory?.toFixed(1) ?? 0}%
                          </span>
                        </div>
                        <div className="w-full bg-gray-800 rounded-full h-2.5">
                          <div
                            className={`${getMetricBarColor(server.metrics.memory ?? 0)} h-2.5 rounded-full transition-all duration-500`}
                            style={{ width: `${Math.min(server.metrics.memory ?? 0, 100)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {displayMetrics.includes('disk') && (
                      <div>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <div className="flex items-center gap-2">
                            <HardDrive className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">/</span>
                          </div>
                          <span className="text-white font-medium">
                            {server.metrics.disk?.toFixed(1) ?? 0}%
                          </span>
                        </div>
                        <div className="w-full bg-gray-800 rounded-full h-2.5">
                          <div
                            className={`${getMetricBarColor(server.metrics.disk ?? 0)} h-2.5 rounded-full transition-all duration-500`}
                            style={{ width: `${Math.min(server.metrics.disk ?? 0, 100)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {displayMetrics.includes('disk_mnt') && server.metrics.disk_mnt !== undefined && (
                      <div>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <div className="flex items-center gap-2">
                            <HardDrive className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">/mnt</span>
                          </div>
                          <span className="text-white font-medium">
                            {server.metrics.disk_mnt?.toFixed(1) ?? 0}%
                          </span>
                        </div>
                        <div className="w-full bg-gray-800 rounded-full h-2.5">
                          <div
                            className={`${getMetricBarColor(server.metrics.disk_mnt ?? 0)} h-2.5 rounded-full transition-all duration-500`}
                            style={{ width: `${Math.min(server.metrics.disk_mnt ?? 0, 100)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {displayMetrics.includes('load') && (
                      <div>
                        <div className="flex items-center justify-between text-sm mb-1">
                          <div className="flex items-center gap-2">
                            <Gauge className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">Load</span>
                          </div>
                          <span className="text-white font-medium text-xs">
                            {server.metrics.load_1m?.toFixed(2) ?? '0.00'} / {server.metrics.load_5m?.toFixed(2) ?? '0.00'} / {server.metrics.load_15m?.toFixed(2) ?? '0.00'}
                          </span>
                        </div>
                        <div className="w-full bg-gray-800 rounded-full h-2.5">
                          <div
                            className="bg-amber-500 h-2.5 rounded-full transition-all duration-500"
                            style={{ width: `${Math.min((server.metrics.load_1m ?? 0) * 10, 100)}%` }}
                          />
                        </div>
                      </div>
                    )}

                    {displayMetrics.includes('uptime') && (
                      <div>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2">
                            <Clock className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">Uptime</span>
                          </div>
                          <span className="text-white font-medium">
                            {formatUptime(server.metrics.uptime)}
                          </span>
                        </div>
                      </div>
                    )}

                    {displayMetrics.includes('network') && (
                      <div>
                        <div className="flex items-center justify-between text-sm">
                          <div className="flex items-center gap-2">
                            <Wifi className="w-4 h-4 text-gray-400" />
                            <span className="text-gray-400">Network</span>
                          </div>
                          <span className="text-white font-medium text-xs">
                            ↓ {formatBytes(server.metrics.network_in)} / ↑ {formatBytes(server.metrics.network_out)}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Offline state */}
                {!isOnline && (
                  <div className="text-center py-4">
                    <p className="text-red-400 font-medium">Server Offline</p>
                    <p className="text-xs text-gray-600 mt-1">
                      Last seen: {server.last_seen ? formatTimeAgo(server.last_seen) : 'Never'}
                    </p>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Server List View */}
      {viewMode === 'list' && (
        <div className="bg-gray-900/80 border border-gray-800 rounded-xl overflow-hidden">
          {/* List Header */}
          <div className="grid grid-cols-12 gap-4 px-6 py-3 bg-gray-800/50 border-b border-gray-700 text-xs font-semibold text-gray-400 uppercase tracking-wider">
            <div className="col-span-1">Status</div>
            <div className="col-span-3">Server</div>
            {displayMetrics.includes('ip') && <div className="col-span-2">IP</div>}
            {displayMetrics.includes('cpu') && <div className="col-span-1 text-right">CPU</div>}
            {displayMetrics.includes('memory') && <div className="col-span-1 text-right">Mem</div>}
            {displayMetrics.includes('disk') && <div className="col-span-1 text-right">Disk</div>}
            {displayMetrics.includes('load') && <div className="col-span-2 text-right">Load</div>}
            {displayMetrics.includes('uptime') && <div className="col-span-1 text-right">Uptime</div>}
          </div>
          
          {/* List Rows */}
          {sortedServers.map((server, idx) => {
            const isOnline = server.status !== 'offline'
            
            return (
              <div 
                key={server.id}
                className={`grid grid-cols-12 gap-4 px-6 py-4 items-center transition-all ${
                  idx !== sortedServers.length - 1 ? 'border-b border-gray-800' : ''
                } ${!isOnline ? 'opacity-60 bg-red-500/5' : 'hover:bg-gray-800/30'}`}
              >
                {/* Status */}
                <div className="col-span-1">
                  <div className={`inline-flex items-center gap-2 px-2 py-1 rounded-full text-xs font-bold ${
                    isOnline 
                      ? 'bg-emerald-500/20 text-emerald-400' 
                      : 'bg-red-500/20 text-red-400'
                  }`}>
                    <div className={`w-2 h-2 rounded-full ${isOnline ? 'bg-emerald-400 animate-pulse' : 'bg-red-400'}`} />
                    {isOnline ? 'ON' : 'OFF'}
                  </div>
                </div>
                
                {/* Server Name */}
                <div className="col-span-3 min-w-0">
                  <p className="font-medium text-white truncate">{server.name}</p>
                  <p className="text-xs text-gray-500 truncate">{server.hostname}</p>
                </div>
                
                {/* IP */}
                {displayMetrics.includes('ip') && (
                  <div className="col-span-2 font-mono text-sm text-cyan-400">
                    {server.ip || '-'}
                  </div>
                )}
                
                {/* Metrics - only show if online */}
                {displayMetrics.includes('cpu') && (
                  <div className="col-span-1 text-right">
                    {isOnline ? (
                      <span className={`font-medium ${
                        (server.metrics.cpu ?? 0) >= 90 ? 'text-red-400' :
                        (server.metrics.cpu ?? 0) >= 70 ? 'text-yellow-400' : 'text-white'
                      }`}>
                        {server.metrics.cpu?.toFixed(0) ?? 0}%
                      </span>
                    ) : <span className="text-gray-600">-</span>}
                  </div>
                )}
                
                {displayMetrics.includes('memory') && (
                  <div className="col-span-1 text-right">
                    {isOnline ? (
                      <span className={`font-medium ${
                        (server.metrics.memory ?? 0) >= 90 ? 'text-red-400' :
                        (server.metrics.memory ?? 0) >= 70 ? 'text-yellow-400' : 'text-white'
                      }`}>
                        {server.metrics.memory?.toFixed(0) ?? 0}%
                      </span>
                    ) : <span className="text-gray-600">-</span>}
                  </div>
                )}
                
                {displayMetrics.includes('disk') && (
                  <div className="col-span-1 text-right">
                    {isOnline ? (
                      <div className="space-y-0.5">
                        <div className="flex items-center justify-end gap-1">
                          <span className="text-xs text-gray-500">/</span>
                          <span className={`font-medium ${
                            (server.metrics.disk ?? 0) >= 90 ? 'text-red-400' :
                            (server.metrics.disk ?? 0) >= 70 ? 'text-yellow-400' : 'text-white'
                          }`}>
                            {server.metrics.disk?.toFixed(0) ?? 0}%
                          </span>
                        </div>
                        {displayMetrics.includes('disk_mnt') && server.metrics.disk_mnt !== undefined && (
                          <div className="flex items-center justify-end gap-1">
                            <span className="text-xs text-gray-500">/mnt</span>
                            <span className={`font-medium ${
                              (server.metrics.disk_mnt ?? 0) >= 90 ? 'text-red-400' :
                              (server.metrics.disk_mnt ?? 0) >= 70 ? 'text-yellow-400' : 'text-white'
                            }`}>
                              {server.metrics.disk_mnt?.toFixed(0) ?? 0}%
                            </span>
                          </div>
                        )}
                      </div>
                    ) : <span className="text-gray-600">-</span>}
                  </div>
                )}
                
                {displayMetrics.includes('load') && (
                  <div className="col-span-2 text-right text-sm text-gray-300">
                    {isOnline ? (
                      `${server.metrics.load_1m?.toFixed(2) ?? '0.00'} / ${server.metrics.load_5m?.toFixed(2) ?? '0.00'}`
                    ) : <span className="text-gray-600">-</span>}
                  </div>
                )}
                
                {displayMetrics.includes('uptime') && (
                  <div className="col-span-1 text-right text-sm text-gray-300">
                    {isOnline ? formatUptime(server.metrics.uptime) : (
                      <span className="text-gray-600 text-xs">
                        {server.last_seen ? formatTimeAgo(server.last_seen) : '-'}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Empty State */}
      {sortedServers.length === 0 && (
        <div className="text-center py-20">
          <ServerIcon className="w-20 h-20 mx-auto mb-4 text-gray-700" />
          <p className="text-2xl text-gray-500 mb-2">No servers configured</p>
          <p className="text-gray-600">Add servers in the dashboard settings</p>
        </div>
      )}

      {/* Footer */}
      <div className="fixed bottom-4 right-4 flex items-center gap-4 text-xs text-gray-600">
        <span className="capitalize">{viewMode} View</span>
        <span>•</span>
        <span>Sort: {sortBy}</span>
        <span>•</span>
        <span>Refresh: {refreshInterval}s</span>
        <span>•</span>
        <span>BoxWatch</span>
      </div>
    </div>
  )
}
