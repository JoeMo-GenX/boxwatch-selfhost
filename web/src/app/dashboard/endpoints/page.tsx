'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Copy, Plus, Trash2, Zap, Check, Lock } from 'lucide-react'

interface Endpoint {
  id: string
  name: string
  servers: string[]
  metrics: string[]
  api_key: string
}

export default function EndpointsPage() {
  const [endpoints, setEndpoints] = useState<Endpoint[]>([])
  const [loading, setLoading] = useState(true)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [plan, setPlan] = useState('hobby')
  const [endpointLimit, setEndpointLimit] = useState(1)

  const API_URL = API_BASE
  
  const PLAN_LIMITS: Record<string, number> = {
    hobby: 1,
    pro: 10,
    team: 25,
    scale: 999999
  }

  useEffect(() => {
    loadEndpoints()
  }, [])

  const loadEndpoints = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      
      // Load endpoints
      const response = await fetch(`${API_URL}/endpoints`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (!response.ok) throw new Error('Failed to load endpoints')
      
      const data = await response.json()
      setEndpoints(data.endpoints || [])
      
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
        setEndpointLimit(PLAN_LIMITS[userPlan] || 1)
      }
    } catch (error) {
      console.error('Failed to load endpoints:', error)
    } finally {
      setLoading(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this endpoint?')) return
    
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/endpoints/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })
      
      if (!response.ok) throw new Error('Failed to delete endpoint')
      
      setEndpoints(endpoints.filter((e) => e.id !== id))
    } catch (error) {
      console.error('Failed to delete endpoint:', error)
    }
  }

  const copyUrl = async (id: string, api_key: string) => {
    const url = `${API_URL}/v/${id}?key=${api_key}`
    await navigator.clipboard.writeText(url)
    setCopiedId(id)
    setTimeout(() => setCopiedId(null), 2000)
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
          <h1 className="text-3xl font-bold text-white mb-2">Custom Endpoints</h1>
          <p className="text-slate-400">
            Create API endpoints to share server data
            <span className="ml-2 text-slate-500">
              ({endpoints.length}/{endpointLimit === 999999 ? '∞' : endpointLimit} used)
            </span>
          </p>
        </div>
        {endpoints.length < endpointLimit ? (
          <Link 
            href="/dashboard/endpoints/new"
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all"
          >
            <Plus className="w-4 h-4" />
            New Endpoint
          </Link>
        ) : (
          <span className="flex items-center gap-2 px-4 py-2 text-slate-400 text-sm">
            Delete an unused endpoint to add more
          </span>
        )}
      </div>

      {/* Limit reached banner */}
      {endpoints.length >= endpointLimit && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 flex items-center justify-between">
          <div>
            <p className="text-amber-400 font-medium">Endpoint limit reached</p>
            <p className="text-sm text-slate-400">
              Your account allows {endpointLimit} endpoint{endpointLimit !== 1 ? 's' : ''}.
              Delete an unused endpoint to add more.
            </p>
          </div>
        </div>
      )}

      {endpoints.length === 0 ? (
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-12 text-center">
          <Zap className="w-16 h-16 mx-auto mb-4 text-slate-600" />
          <h3 className="text-lg font-semibold text-white mb-2">No endpoints yet</h3>
          <p className="text-slate-400 mb-6 max-w-md mx-auto">
            Create custom API endpoints to share server metrics with your team or integrate with external tools.
          </p>
          <Link 
            href="/dashboard/endpoints/new"
            className="inline-flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all"
          >
            <Plus className="w-4 h-4" />
            Create Your First Endpoint
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {endpoints.map((endpoint) => (
            <div key={endpoint.id} className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-700/50 flex items-center justify-between">
                <div>
                  <h3 className="font-semibold text-white">{endpoint.name}</h3>
                  <p className="text-sm text-slate-400 mt-1">
                    {endpoint.servers.length} servers • {endpoint.metrics.length} metrics
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => copyUrl(endpoint.id, endpoint.api_key)}
                    className="flex items-center gap-2 px-3 py-2 bg-slate-800 border border-slate-700 rounded-lg text-slate-300 hover:bg-slate-700 transition-colors"
                  >
                    {copiedId === endpoint.id ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Copy className="w-4 h-4" />
                    )}
                    <span className="text-sm">{copiedId === endpoint.id ? 'Copied!' : 'Copy URL'}</span>
                  </button>
                  <button
                    onClick={() => handleDelete(endpoint.id)}
                    className="p-2 bg-red-500/20 border border-red-500/30 rounded-lg text-red-400 hover:bg-red-500/30 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="p-6">
                <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 font-mono text-sm">
                  <span className="text-slate-500">GET</span>{' '}
                  <span className="text-cyan-400">/v/{endpoint.id}?key={endpoint.api_key}</span>
                </div>
                <div className="mt-4 flex flex-wrap gap-2 items-center">
                  <span className="text-xs text-slate-500">Servers:</span>
                  {endpoint.servers.slice(0, 3).map((server) => (
                    <span key={server} className="text-xs bg-slate-800 px-2 py-1 rounded text-slate-300">
                      {server}
                    </span>
                  ))}
                  {endpoint.servers.length > 3 && (
                    <span className="text-xs text-slate-500">
                      +{endpoint.servers.length - 3} more
                    </span>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
