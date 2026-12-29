'use client'

import { API_BASE, APP_ORIGIN } from '@/lib/config'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ExternalLink, Plus, Trash2, Tv, Pencil, Lock } from 'lucide-react'

interface TVDashboard {
  id: string
  name: string
  widgets: any[]
  key: string
}

export default function DisplaysPage() {
  const [dashboards, setDashboards] = useState<TVDashboard[]>([])
  const [loading, setLoading] = useState(true)
  const [plan, setPlan] = useState('hobby')
  const [dashboardLimit, setDashboardLimit] = useState(0)

  const API_URL = API_BASE
  
  const PLAN_LIMITS: Record<string, number> = {
    hobby: 0,
    pro: 3,
    team: 6,
    scale: 25
  }

  useEffect(() => {
    loadDashboards()
  }, [])

  const loadDashboards = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      
      // Load dashboards
      const response = await fetch(`${API_URL}/dashboards`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (!response.ok) throw new Error('Failed to load dashboards')
      
      const data = await response.json()
      setDashboards(data.dashboards || [])
      
      // Load user plan
      const userResponse = await fetch(`${API_URL}/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (userResponse.ok) {
        const userData = await userResponse.json()
        const userPlan = userData.user?.plan || 'hobby'
        setPlan(userPlan)
        setDashboardLimit(PLAN_LIMITS[userPlan] || 0)
      }
    } catch (error) {
      console.error('Failed to load TV dashboards:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleCreate = async () => {
    const name = prompt('Dashboard name:')
    if (!name) return

    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/dashboards`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name }),
      })
      
      const data = await response.json()
      
      if (!response.ok) {
        throw new Error(data.error || 'Failed to create dashboard')
      }
      
      setDashboards([...dashboards, data.dashboard])
    } catch (error: any) {
      console.error('Failed to create dashboard:', error)
      alert(error.message || 'Failed to create dashboard')
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this dashboard?')) return
    
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/dashboards/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })
      
      if (!response.ok) throw new Error('Failed to delete dashboard')
      
      setDashboards(dashboards.filter((d) => d.id !== id))
    } catch (error) {
      console.error('Failed to delete dashboard:', error)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-white mb-2">TV Dashboards</h1>
          <p className="text-slate-400">
            Create full-screen dashboards for monitoring displays
            {dashboardLimit > 0 && (
              <span className="ml-2 text-slate-500">
                ({dashboards.length}/{dashboardLimit} used)
              </span>
            )}
          </p>
        </div>
        {dashboardLimit > 0 ? (
          <button 
            onClick={handleCreate}
            disabled={dashboards.length >= dashboardLimit}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <Plus className="w-4 h-4" />
            New Dashboard
          </button>
        ) : (
          <span className="flex items-center gap-2 px-4 py-2 text-slate-400 text-sm">
            TV Dashboards
          </span>
        )}
      </div>

      {dashboards.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-12 text-center">
          {dashboardLimit === 0 ? (
            <>
              <Tv className="w-16 h-16 mx-auto mb-4 text-slate-600" />
              <h3 className="text-lg font-semibold text-white mb-2">TV Dashboards</h3>
              <p className="text-slate-400 mb-6 max-w-md mx-auto">
                Create beautiful full-screen dashboards for your office wall, NOC, or any monitoring display.
              </p>
              <p className="text-slate-500 text-sm mt-4">
                All accounts include up to 6 TV dashboards.
              </p>
            </>
          ) : (
            <>
              <Tv className="w-16 h-16 mx-auto mb-4 text-slate-600" />
              <h3 className="text-lg font-semibold text-white mb-2">No TV dashboards yet</h3>
              <p className="text-slate-400 mb-6 max-w-md mx-auto">
                Create beautiful full-screen dashboards for your office wall, NOC, or any monitoring display.
              </p>
              <button 
                onClick={handleCreate}
                className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all"
              >
                <Plus className="w-4 h-4" />
                Create Your First Dashboard
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {dashboards.map((dashboard) => (
            <div key={dashboard.id} className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-700/50 flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-white">{dashboard.name}</h3>
                  <p className="text-sm text-slate-400 mt-1">
                    {dashboard.widgets?.length || 0} widgets
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link 
                    href={`/dashboard/displays/${dashboard.id}/edit`}
                    className="flex items-center gap-2 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700 transition-colors"
                  >
                    <Pencil className="w-4 h-4" />
                    <span className="text-sm">Edit</span>
                  </Link>
                  <Link
                    href={`/tv/${dashboard.id}?key=${dashboard.key}`}
                    target="_blank"
                    className="flex items-center gap-2 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700 transition-colors"
                  >
                    <ExternalLink className="w-4 h-4" />
                    <span className="text-sm">TV Mode</span>
                  </Link>
                  <button
                    onClick={() => handleDelete(dashboard.id)}
                    className="p-2 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 hover:bg-red-500/30 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-6">
                <p className="text-xs text-slate-500 mb-2">TV URL (share with your team):</p>
                <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 font-mono text-sm text-cyan-400 break-all">
                  {APP_ORIGIN}/tv/{dashboard.id}?key={dashboard.key}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
