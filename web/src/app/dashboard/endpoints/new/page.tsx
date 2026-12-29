'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'

interface Server {
  id: string
  name: string
  hostname: string
  active: boolean
}

const AVAILABLE_METRICS = [
  { id: 'cpu_usage', label: 'CPU Usage' },
  { id: 'memory_usage', label: 'Memory Usage' },
  { id: 'disk_usage', label: 'Disk (/) Usage' },
  { id: 'disk_mnt_usage', label: 'Disk (/mnt) Usage' },
  { id: 'network_in', label: 'Network In' },
  { id: 'network_out', label: 'Network Out' },
  { id: 'load_average', label: 'Load Average' },
  { id: 'uptime', label: 'Uptime' },
]

export default function NewEndpointPage() {
  const router = useRouter()
  const [name, setName] = useState('')
  const [servers, setServers] = useState<Server[]>([])
  const [selectedServers, setSelectedServers] = useState<string[]>([])
  const [selectedMetrics, setSelectedMetrics] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [loadingServers, setLoadingServers] = useState(true)

  const API_URL = API_BASE

  useEffect(() => {
    loadServers()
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
      // Only show active servers (within plan limit)
      const activeServers = (data.servers || []).filter((s: Server) => s.active !== false)
      setServers(activeServers)
    } catch (error) {
      console.error('Failed to load servers:', error)
    } finally {
      setLoadingServers(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/endpoints`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name,
          servers: selectedServers,
          metrics: selectedMetrics
        }),
      })

      if (!response.ok) throw new Error('Failed to create endpoint')
      
      router.push('/dashboard/endpoints')
    } catch (error) {
      console.error('Failed to create endpoint:', error)
      alert('Failed to create endpoint')
    } finally {
      setLoading(false)
    }
  }

  const toggleServer = (id: string) => {
    setSelectedServers((prev) =>
      prev.includes(id) ? prev.filter((s) => s !== id) : [...prev, id]
    )
  }

  const toggleMetric = (id: string) => {
    setSelectedMetrics((prev) =>
      prev.includes(id) ? prev.filter((m) => m !== id) : [...prev, id]
    )
  }

  const isValid = name && selectedServers.length > 0 && selectedMetrics.length > 0

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <Link href="/dashboard/endpoints" className="flex items-center gap-2 text-sm text-slate-400 hover:text-white mb-4">
          <ArrowLeft className="w-4 h-4" />
          Back to endpoints
        </Link>
        <h1 className="text-3xl font-bold text-white mb-2">Create Endpoint</h1>
        <p className="text-slate-400">Build a custom API endpoint to share server data</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Endpoint Name */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Endpoint Details</h2>
          <div className="space-y-2">
            <label htmlFor="name" className="block text-sm text-slate-400">Name</label>
            <input
              id="name"
              type="text"
              placeholder="Production Servers"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              className="w-full px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500 outline-none"
            />
          </div>
        </div>

        {/* Select Servers */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Select Servers</h2>
          {loadingServers ? (
            <div className="flex items-center justify-center py-8">
              <div className="w-8 h-8 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
            </div>
          ) : servers.length === 0 ? (
            <p className="text-slate-400 text-sm">No servers available. Add servers first.</p>
          ) : (
            <div className="grid grid-cols-2 gap-3">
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
                  <div>
                    <span className="text-sm font-medium">{server.name || server.hostname}</span>
                    {server.name && server.hostname && (
                      <p className="text-xs text-slate-500">{server.hostname}</p>
                    )}
                  </div>
                </label>
              ))}
            </div>
          )}
        </div>

        {/* Select Metrics */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Select Metrics</h2>
          <div className="grid grid-cols-2 gap-3">
            {AVAILABLE_METRICS.map((metric) => (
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
                <span className="text-sm font-medium">{metric.label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Preview */}
        {selectedServers.length > 0 && selectedMetrics.length > 0 && (
          <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
            <h2 className="text-lg font-semibold text-white mb-4">Preview</h2>
            <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 font-mono text-sm text-cyan-400">
              GET /v/[endpoint-id]?key=[key]
            </div>
            <p className="text-xs text-slate-500 mt-2">
              Returns JSON with metrics from {selectedServers.length} server(s)
            </p>
          </div>
        )}

        {/* Actions */}
        <div className="flex gap-3">
          <button
            type="submit"
            disabled={!isValid || loading}
            className="px-6 py-3 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? 'Creating...' : 'Create Endpoint'}
          </button>
          <Link
            href="/dashboard/endpoints"
            className="px-6 py-3 bg-slate-800 border border-slate-700 text-slate-300 font-medium rounded-lg hover:bg-slate-700 transition-colors"
          >
            Cancel
          </Link>
        </div>
      </form>
    </div>
  )
}
