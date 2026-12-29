'use client'

import { API_BASE, APP_ORIGIN } from '@/lib/config'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { ArrowLeft, Save, ExternalLink, Check, Cpu, Activity, HardDrive, Gauge, LayoutGrid, Clock, Wifi, Globe, RefreshCw, List, Grid3X3, ArrowUpDown } from 'lucide-react'
import Link from 'next/link'

interface Server {
  id: string
  name: string
  hostname: string
  active: boolean
}

interface Dashboard {
  id: string
  name: string
  layout: {
    servers?: string[]
    columns?: number
    metrics?: string[]
    refreshInterval?: number
    viewMode?: 'grid' | 'list'
    sortBy?: 'name' | 'ip' | 'status' | 'cpu' | 'memory' | 'disk'
    offlinePosition?: 'top' | 'bottom'
  }
  key: string
}

const VIEW_MODES = [
  { value: 'grid', label: 'Grid View', icon: Grid3X3 },
  { value: 'list', label: 'List View', icon: List },
]

const SORT_OPTIONS = [
  { value: 'name', label: 'Name' },
  { value: 'ip', label: 'IP Address' },
  { value: 'status', label: 'Status' },
  { value: 'cpu', label: 'CPU Usage' },
  { value: 'memory', label: 'Memory Usage' },
  { value: 'disk', label: 'Disk Usage' },
]

const OFFLINE_POSITIONS = [
  { value: 'bottom', label: 'Show Offline at Bottom' },
  { value: 'top', label: 'Show Offline at Top' },
]

const AVAILABLE_METRICS = [
  { id: 'ip', label: 'IP Address', icon: Globe },
  { id: 'cpu', label: 'CPU Usage', icon: Cpu },
  { id: 'memory', label: 'Memory Usage', icon: Activity },
  { id: 'disk', label: 'Disk (/) Usage', icon: HardDrive },
  { id: 'disk_mnt', label: 'Disk (/mnt) Usage', icon: HardDrive },
  { id: 'load', label: 'Load Average', icon: Gauge },
  { id: 'uptime', label: 'Uptime', icon: Clock },
  { id: 'network', label: 'Network I/O', icon: Wifi },
]

const COLUMN_OPTIONS = [
  { value: 2, label: '2 Columns' },
  { value: 3, label: '3 Columns' },
  { value: 4, label: '4 Columns' },
  { value: 5, label: '5 Columns' },
]

const REFRESH_OPTIONS = [
  { value: 10, label: '10 seconds' },
  { value: 30, label: '30 seconds' },
  { value: 60, label: '1 minute' },
  { value: 300, label: '5 minutes' },
]

export default function EditTVDashboardPage() {
  const params = useParams()
  const router = useRouter()
  const dashboardId = params.id as string
  
  const [dashboard, setDashboard] = useState<Dashboard | null>(null)
  const [servers, setServers] = useState<Server[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  
  // Form state
  const [name, setName] = useState('')
  const [selectedServers, setSelectedServers] = useState<string[]>([])
  const [columns, setColumns] = useState(3)
  const [selectedMetrics, setSelectedMetrics] = useState<string[]>(['cpu', 'memory', 'disk'])
  const [refreshInterval, setRefreshInterval] = useState(30)
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [sortBy, setSortBy] = useState<'name' | 'ip' | 'status' | 'cpu' | 'memory' | 'disk'>('name')
  const [offlinePosition, setOfflinePosition] = useState<'top' | 'bottom'>('bottom')

  const API_URL = API_BASE

  useEffect(() => {
    loadData()
  }, [dashboardId])

  const loadData = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      
      // Load dashboard
      const dashRes = await fetch(`${API_URL}/dashboards/${dashboardId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (!dashRes.ok) throw new Error('Failed to load dashboard')
      
      const dashData = await dashRes.json()
      const dash = dashData.dashboard
      
      // Parse layout if it's a string
      if (typeof dash.layout === 'string') {
        try {
          dash.layout = JSON.parse(dash.layout)
        } catch (e) {
          dash.layout = {}
        }
      }
      
      setDashboard(dash)
      setName(dash.name)
      setSelectedServers(dash.layout?.servers || [])
      setColumns(dash.layout?.columns || 3)
      setSelectedMetrics(dash.layout?.metrics || ['cpu', 'memory', 'disk'])
      setRefreshInterval(dash.layout?.refreshInterval || 30)
      setViewMode(dash.layout?.viewMode || 'grid')
      setSortBy(dash.layout?.sortBy || 'name')
      setOfflinePosition(dash.layout?.offlinePosition || 'bottom')
      
      // Load servers
      const serversRes = await fetch(`${API_URL}/servers`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (!serversRes.ok) throw new Error('Failed to load servers')
      
      const serversData = await serversRes.json()
      setServers(serversData.servers?.filter((s: Server) => s.active !== false) || [])
    } catch (error) {
      console.error('Failed to load data:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/dashboards/${dashboardId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          layout: {
            servers: selectedServers,
            columns,
            metrics: selectedMetrics,
            refreshInterval,
            viewMode,
            sortBy,
            offlinePosition,
          },
        }),
      })
      
      if (!response.ok) throw new Error('Failed to save dashboard')
      
      setSaved(true)
      setTimeout(() => setSaved(false), 2000)
    } catch (error) {
      console.error('Failed to save dashboard:', error)
      alert('Failed to save dashboard')
    } finally {
      setSaving(false)
    }
  }

  const handleRegenerateKey = async () => {
    if (!confirm('Regenerate TV URL? The old URL will stop working.')) return
    
    setRegenerating(true)
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/dashboards/${dashboardId}/regenerate-key`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (!response.ok) throw new Error('Failed to regenerate key')
      
      const data = await response.json()
      setDashboard(prev => prev ? { ...prev, key: data.key } : null)
    } catch (error) {
      console.error('Failed to regenerate key:', error)
      alert('Failed to regenerate key')
    } finally {
      setRegenerating(false)
    }
  }

  const toggleServer = (serverId: string) => {
    setSelectedServers(prev => 
      prev.includes(serverId) 
        ? prev.filter(id => id !== serverId)
        : [...prev, serverId]
    )
  }

  const toggleMetric = (metricId: string) => {
    setSelectedMetrics(prev => 
      prev.includes(metricId) 
        ? prev.filter(id => id !== metricId)
        : [...prev, metricId]
    )
  }

  const selectAllServers = () => {
    setSelectedServers(servers.map(s => s.id))
  }

  const selectNoServers = () => {
    setSelectedServers([])
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  if (!dashboard) {
    return (
      <div className="text-center py-12">
        <p className="text-slate-400">Dashboard not found</p>
        <Link href="/dashboard/displays" className="text-cyan-400 hover:text-cyan-300 mt-4 inline-block">
          Back to dashboards
        </Link>
      </div>
    )
  }

  const previewUrl = `${APP_ORIGIN}/tv/${dashboardId}?key=${dashboard.key}`

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-center justify-between">
        <div>
          <Link href="/dashboard/displays" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-4">
            <ArrowLeft className="w-4 h-4" />
            Back to dashboards
          </Link>
          <h1 className="text-3xl font-bold text-white mb-2">Edit Dashboard</h1>
        </div>
        <div className="flex items-center gap-3">
          <Link 
            href={previewUrl}
            target="_blank"
            className="flex items-center gap-2 px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700 transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            Preview
          </Link>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50"
          >
            {saved ? <Check className="w-4 h-4" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving...' : saved ? 'Saved!' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Dashboard Name */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Dashboard Name</h2>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="My Dashboard"
          className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
        />
      </div>

      {/* Select Servers */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-white">Servers to Display</h2>
          <div className="flex gap-2">
            <button
              onClick={selectAllServers}
              className="px-3 py-1 text-sm bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700"
            >
              Select All
            </button>
            <button
              onClick={selectNoServers}
              className="px-3 py-1 text-sm bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700"
            >
              Clear All
            </button>
          </div>
        </div>
        <p className="text-sm text-slate-400 mb-4">
          {selectedServers.length === 0 
            ? 'No servers selected - dashboard will show all active servers'
            : `${selectedServers.length} server${selectedServers.length !== 1 ? 's' : ''} selected`}
        </p>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {servers.map((server) => (
            <label
              key={server.id}
              className={`flex items-center gap-3 p-4 rounded-lg border cursor-pointer transition-all ${
                selectedServers.includes(server.id)
                  ? 'bg-cyan-500/10 border-cyan-500/50 text-white'
                  : 'bg-slate-800/30 border-slate-700 text-slate-300 hover:border-slate-600'
              }`}
            >
              <input
                type="checkbox"
                checked={selectedServers.includes(server.id)}
                onChange={() => toggleServer(server.id)}
                className="w-4 h-4 rounded border-slate-600 text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0 bg-slate-800"
              />
              <div className="min-w-0">
                <span className="text-sm font-medium block truncate">{server.name || server.hostname}</span>
                {server.name && <span className="text-xs text-slate-500 block truncate">{server.hostname}</span>}
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Layout Options */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Layout Options</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* View Mode */}
          <div>
            <label className="block text-sm text-slate-400 mb-2">View Mode</label>
            <div className="flex gap-2">
              {VIEW_MODES.map((mode) => {
                const Icon = mode.icon
                return (
                  <button
                    key={mode.value}
                    onClick={() => setViewMode(mode.value as 'grid' | 'list')}
                    className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-all ${
                      viewMode === mode.value
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                        : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {mode.label}
                  </button>
                )
              })}
            </div>
          </div>
          
          {/* Columns (only show for grid view) */}
          {viewMode === 'grid' && (
            <div>
              <label className="block text-sm text-slate-400 mb-2">Grid Columns</label>
              <div className="flex gap-2">
                {COLUMN_OPTIONS.map((option) => (
                  <button
                    key={option.value}
                    onClick={() => setColumns(option.value)}
                    className={`flex-1 px-3 py-2 rounded-lg border text-sm font-medium transition-all ${
                      columns === option.value
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                        : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {option.value}
                  </button>
                ))}
              </div>
            </div>
          )}
          
          {/* Refresh Interval */}
          <div>
            <label className="block text-sm text-slate-400 mb-2">Refresh Interval</label>
            <select
              value={refreshInterval}
              onChange={(e) => setRefreshInterval(Number(e.target.value))}
              className="w-full px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 outline-none cursor-pointer"
            >
              {REFRESH_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Sorting Options */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4 flex items-center gap-2">
          <ArrowUpDown className="w-5 h-5 text-cyan-400" />
          Sorting Options
        </h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Sort By */}
          <div>
            <label className="block text-sm text-slate-400 mb-2">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="w-full px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 outline-none cursor-pointer"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          
          {/* Offline Position */}
          <div>
            <label className="block text-sm text-slate-400 mb-2">Offline Server Position</label>
            <div className="flex gap-2">
              {OFFLINE_POSITIONS.map((option) => (
                <button
                  key={option.value}
                  onClick={() => setOfflinePosition(option.value as 'top' | 'bottom')}
                  className={`flex-1 px-3 py-2 rounded-lg border text-sm font-medium transition-all ${
                    offlinePosition === option.value
                      ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                      : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Metrics to Show */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Metrics to Display</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {AVAILABLE_METRICS.map((metric) => {
            const Icon = metric.icon
            return (
              <label
                key={metric.id}
                className={`flex items-center gap-3 p-4 rounded-lg border cursor-pointer transition-all ${
                  selectedMetrics.includes(metric.id)
                    ? 'bg-cyan-500/10 border-cyan-500/50 text-white'
                    : 'bg-slate-800/30 border-slate-700 text-slate-300 hover:border-slate-600'
                }`}
              >
                <input
                  type="checkbox"
                  checked={selectedMetrics.includes(metric.id)}
                  onChange={() => toggleMetric(metric.id)}
                  className="w-4 h-4 rounded border-slate-600 text-cyan-500 focus:ring-cyan-500 focus:ring-offset-0 bg-slate-800"
                />
                <Icon className="w-4 h-4" />
                <span className="text-sm font-medium">{metric.label}</span>
              </label>
            )
          })}
        </div>
      </div>

      {/* Preview URL */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">TV Display URL</h2>
        <p className="text-sm text-slate-400 mb-3">
          Open this URL on your TV or monitoring display. No login required.
        </p>
        <div className="flex gap-2">
          <div className="flex-1 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg font-mono text-sm text-cyan-400 overflow-x-auto">
            {previewUrl}
          </div>
          <button
            onClick={() => {
              navigator.clipboard.writeText(previewUrl)
            }}
            className="px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700 transition-colors"
          >
            Copy
          </button>
          <button
            onClick={handleRegenerateKey}
            disabled={regenerating}
            className="px-4 py-3 bg-amber-500/20 border border-amber-500/50 rounded-lg text-amber-400 hover:bg-amber-500/30 transition-colors disabled:opacity-50 flex items-center gap-2"
            title="Generate new URL (old URL will stop working)"
          >
            <RefreshCw className={`w-4 h-4 ${regenerating ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>
    </div>
  )
}
