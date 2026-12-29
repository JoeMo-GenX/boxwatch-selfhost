'use client'

import { useEffect, useState } from 'react'
import { API_BASE } from '@/lib/config'
import { authGet } from '@/lib/auth'

export default function StatsPage() {
  const [stats, setStats] = useState<any>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    authGet(`${API_BASE}/admin/stats`).then(setStats).catch(err => setError(err.message))
  }, [])

  if (error) return <div className="p-8 text-red-400">{error}</div>
  if (!stats) return <div className="p-8 text-slate-400">Loading...</div>

  const cards: [string, string | number][] = [
    ['Users', stats.users.total],
    ['Admins', stats.users.admins],
    ['New users (7 days)', stats.users.recent],
    ['Servers', stats.servers.total],
    ['Servers online', stats.servers.online],
    ['Alert rules', stats.alerts.rules],
    ['Alerts triggered', stats.alerts.triggered],
    ['TV dashboards', stats.dashboards],
    ['Status pages', stats.status_pages],
  ]

  return (
    <div className="p-8 space-y-6">
      <h1 className="text-2xl font-bold text-white">Instance stats</h1>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {cards.map(([label, value]) => (
          <div key={label} className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-4">
            <p className="text-slate-400 text-sm">{label}</p>
            <p className="text-2xl font-bold text-white">{value}</p>
          </div>
        ))}
      </div>
      <p className="text-slate-400 text-sm">
        Sign-ups are {stats.signups_open ? 'open' : 'closed'}. Change ALLOW_SIGNUPS in your .env file.
      </p>
    </div>
  )
}
