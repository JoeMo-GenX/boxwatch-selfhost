'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import { authGet } from '@/lib/auth'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'

const API_URL = API_BASE

const COLORS = ['#06b6d4', '#22c55e', '#eab308', '#ef4444', '#8b5cf6', '#ec4899', '#f97316', '#14b8a6', '#6366f1', '#84cc16', '#f43f5e', '#0ea5e9', '#a855f7', '#10b981', '#f59e0b', '#e11d48']

const METRICS = [
  { value: 'cpu', label: 'CPU %' },
  { value: 'memory', label: 'Memory %' },
  { value: 'disk', label: 'Disk %' },
  { value: 'load_1m', label: 'Load (1m)' },
  { value: 'network_in', label: 'Network In' },
  { value: 'network_out', label: 'Network Out' },
]

const TIME_RANGES = [
  { value: 1, label: '1h' },
  { value: 6, label: '6h' },
  { value: 24, label: '24h' },
  { value: 168, label: '7d' },
]

interface Server { id: number; hostname: string; name?: string; group_name?: string }
interface Group { id: number; name: string }

export default function ComparePage() {
  const [servers, setServers] = useState<Server[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [selectedServerIds, setSelectedServerIds] = useState<number[]>([])
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null)
  const [metric, setMetric] = useState('cpu')
  const [hours, setHours] = useState(24)
  const [chartData, setChartData] = useState<any[]>([])
  const [serverNames, setServerNames] = useState<Record<number, string>>({})
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    loadServersAndGroups()
  }, [])

  async function loadServersAndGroups() {
    try {
      const [serversRes, groupsRes] = await Promise.all([
        authGet(`${API_URL}/servers`),
        authGet(`${API_URL}/groups`)
      ])
      setServers(serversRes.servers || [])
      setGroups(groupsRes.groups || [])
    } catch (err) {
      console.error(err)
    }
  }

  async function loadComparison() {
    setLoading(true)
    try {
      const params = new URLSearchParams({ metric, hours: hours.toString() })
      if (selectedGroupId) {
        params.set('group_id', selectedGroupId.toString())
      } else {
        params.set('server_ids', selectedServerIds.join(','))
      }

      const data = await authGet(`${API_URL}/servers/compare?${params}`)

      const nameMap: Record<number, string> = {}
      const allTimestamps = new Set<string>()

      data.servers.forEach((s: any) => {
        nameMap[s.id] = s.hostname
        s.data.forEach((d: any) => allTimestamps.add(d.timestamp))
      })

      const sorted = Array.from(allTimestamps).sort()
      const merged = sorted.map(ts => {
        const point: any = { timestamp: new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }
        data.servers.forEach((s: any) => {
          const match = s.data.find((d: any) => d.timestamp === ts)
          point[`server_${s.id}`] = match ? match.value : null
        })
        return point
      })

      setChartData(merged)
      setServerNames(nameMap)
    } catch (err) {
      console.error(err)
    }
    setLoading(false)
  }

  const toggleServer = (id: number) => {
    setSelectedGroupId(null)
    setSelectedServerIds(prev =>
      prev.includes(id) ? prev.filter(s => s !== id) : [...prev, id]
    )
  }

  const selectGroup = (groupId: number) => {
    setSelectedServerIds([])
    setSelectedGroupId(groupId)
  }

  const canCompare = selectedGroupId || selectedServerIds.length >= 2

  return (
    <div className="p-4 md:p-6">
      <h1 className="text-2xl font-bold text-white mb-6">Compare Servers</h1>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        {/* Server selection */}
        <div className="bg-gray-800 rounded-lg p-4 max-h-80 overflow-y-auto">
          <h3 className="text-sm font-medium text-gray-400 mb-2">Select Servers</h3>
          {groups.length > 0 && (
            <>
              {groups.map(g => (
                <button key={g.id} onClick={() => selectGroup(g.id)}
                  className={`block w-full text-left px-3 py-1.5 rounded text-sm mb-1 ${selectedGroupId === g.id ? 'bg-cyan-600 text-white' : 'text-gray-300 hover:bg-gray-700'}`}>
                  📁 {g.name}
                </button>
              ))}
              <div className="border-t border-gray-700 my-2" />
            </>
          )}
          {servers.map(s => (
            <label key={s.id} className="flex items-center gap-2 px-3 py-1 text-sm text-gray-300 hover:bg-gray-700 rounded cursor-pointer">
              <input type="checkbox" checked={selectedServerIds.includes(s.id)}
                onChange={() => toggleServer(s.id)} className="rounded" />
              {s.name || s.hostname}
            </label>
          ))}
        </div>

        {/* Metric + Time */}
        <div className="bg-gray-800 rounded-lg p-4">
          <h3 className="text-sm font-medium text-gray-400 mb-2">Metric</h3>
          <select value={metric} onChange={e => setMetric(e.target.value)}
            className="w-full bg-gray-700 text-white rounded px-3 py-2 mb-4 border border-gray-600">
            {METRICS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>

          <h3 className="text-sm font-medium text-gray-400 mb-2">Time Range</h3>
          <div className="flex gap-2">
            {TIME_RANGES.map(t => (
              <button key={t.value} onClick={() => setHours(t.value)}
                className={`px-3 py-1.5 rounded text-sm ${hours === t.value ? 'bg-cyan-600 text-white' : 'bg-gray-700 text-gray-300 hover:bg-gray-600'}`}>
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {/* Compare button */}
        <div className="bg-gray-800 rounded-lg p-4 flex items-end">
          <button onClick={loadComparison} disabled={!canCompare || loading}
            className="w-full bg-cyan-600 text-white rounded-lg py-3 font-medium disabled:opacity-50 disabled:cursor-not-allowed hover:bg-cyan-700 transition-colors">
            {loading ? 'Loading...' : 'Compare'}
          </button>
        </div>
      </div>

      {/* Chart */}
      {chartData.length > 0 && (
        <div className="bg-gray-800 rounded-lg p-4">
          <ResponsiveContainer width="100%" height={400}>
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" stroke="#333" />
              <XAxis dataKey="timestamp" stroke="#888" fontSize={12} />
              <YAxis stroke="#888" fontSize={12} />
              <Tooltip contentStyle={{ backgroundColor: '#1a1a2e', border: '1px solid #333', color: '#fff' }} />
              <Legend />
              {Object.keys(serverNames).map((id, idx) => (
                <Line key={id} type="monotone" dataKey={`server_${id}`}
                  name={serverNames[parseInt(id)]}
                  stroke={COLORS[idx % COLORS.length]}
                  strokeWidth={2} dot={false} connectNulls />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {chartData.length === 0 && !loading && (
        <div className="bg-gray-800 rounded-lg p-12 text-center">
          <p className="text-gray-400">Select servers and click Compare to see metrics side by side</p>
        </div>
      )}
    </div>
  )
}
