'use client'

import { API_BASE, APP_ORIGIN } from '@/lib/config'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Save, ExternalLink } from 'lucide-react'

interface Server {
  id: number
  name: string
  hostname: string
}

interface StatusPage {
  id: string
  slug: string
  name: string
  description: string | null
  servers: number[]
  theme: 'dark' | 'light'
  enabled: boolean
}

export default function EditStatusPage() {
  const params = useParams()
  const router = useRouter()
  const pageId = params.id as string

  const [statusPage, setStatusPage] = useState<StatusPage | null>(null)
  const [servers, setServers] = useState<Server[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const [formData, setFormData] = useState({
    name: '',
    slug: '',
    description: '',
    servers: [] as number[],
    theme: 'dark' as 'dark' | 'light',
    enabled: true
  })

  const API_URL = API_BASE
  const STATUS_URL = `${APP_ORIGIN}/status`

  useEffect(() => {
    fetchData()
  }, [pageId])

  const fetchData = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      if (!token) {
        router.push('/login')
        return
      }

      // Get status page details
      const pageResponse = await fetch(`${API_URL}/status-pages/${pageId}`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!pageResponse.ok) {
        throw new Error('Status page not found')
      }

      const pageData = await pageResponse.json()
      const page = pageData.status_page
      setStatusPage(page)
      setFormData({
        name: page.name || '',
        slug: page.slug || '',
        description: page.description || '',
        servers: page.servers || [],
        theme: page.theme || 'dark',
        enabled: page.enabled !== false
      })

      // Get servers
      const serversResponse = await fetch(`${API_URL}/servers`, {
        headers: {
          'Authorization': `Bearer ${token}`,
        },
      })

      if (serversResponse.ok) {
        const serversData = await serversResponse.json()
        setServers(serversData.servers.filter((s: any) => s.active !== false))
      }

      setLoading(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load data')
      setLoading(false)
    }
  }

  const handleSave = async () => {
    setSaving(true)
    setError(null)
    setSuccess(null)

    try {
      const token = localStorage.getItem('boxwatch_token')

      const response = await fetch(`${API_URL}/status-pages/${pageId}`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          name: formData.name,
          slug: formData.slug,
          description: formData.description || null,
          servers: formData.servers,
          theme: formData.theme,
          enabled: formData.enabled
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to save')
      }

      setSuccess('Status page updated successfully!')
      
      // Update local state
      const data = await response.json()
      if (data.status_page) {
        setStatusPage(data.status_page)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save')
    } finally {
      setSaving(false)
    }
  }

  const toggleServer = (serverId: number) => {
    setFormData(prev => ({
      ...prev,
      servers: prev.servers.includes(serverId)
        ? prev.servers.filter(id => id !== serverId)
        : [...prev.servers, serverId]
    }))
  }

  if (loading) {
    return (
      <div className="p-8">
        <div className="animate-pulse">
          <div className="h-8 bg-slate-700 rounded w-1/4 mb-8"></div>
          <div className="h-64 bg-slate-700 rounded"></div>
        </div>
      </div>
    )
  }

  if (error && !statusPage) {
    return (
      <div className="p-8">
        <div className="text-center py-12">
          <p className="text-red-400 mb-4">{error}</p>
          <Link href="/dashboard/status" className="text-cyan-400 hover:text-cyan-300">
            ← Back to Status Pages
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard/status"
            className="p-2 text-slate-400 hover:text-white hover:bg-slate-800 rounded-lg transition-colors"
          >
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-white">Edit Status Page</h1>
            <p className="text-slate-400">{formData.name || 'Untitled'}</p>
          </div>
        </div>
        <div className="flex gap-3">
          <a
            href={`${STATUS_URL}/${formData.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 px-4 py-2 text-slate-400 hover:text-white border border-slate-700 rounded-lg transition-colors"
          >
            <ExternalLink className="w-4 h-4" />
            Preview
          </a>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Messages */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 text-red-400">
          {error}
        </div>
      )}
      {success && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-4 text-emerald-400">
          {success}
        </div>
      )}

      {/* Form */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Basic Info */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Basic Information</h2>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-slate-400 mb-2">Page Name</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                className="w-full px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 outline-none"
                placeholder="My Status Page"
              />
            </div>

            <div>
              <label className="block text-sm text-slate-400 mb-2">URL Slug</label>
              <div className="flex items-center gap-2">
                <span className="text-slate-500 text-sm">/status/</span>
                <input
                  type="text"
                  value={formData.slug}
                  onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                  className="flex-1 px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 outline-none"
                  placeholder="my-company"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm text-slate-400 mb-2">Description (optional)</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                className="w-full px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white focus:border-cyan-500 outline-none resize-none"
                rows={3}
                placeholder="Monitor the status of our services"
              />
            </div>
          </div>
        </div>

        {/* Settings */}
        <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">Settings</h2>
          
          <div className="space-y-4">
            <div>
              <label className="block text-sm text-slate-400 mb-2">Theme</label>
              <div className="flex gap-2">
                {(['light', 'dark'] as const).map((theme) => (
                  <button
                    key={theme}
                    onClick={() => setFormData({ ...formData, theme })}
                    className={`flex-1 px-4 py-2 rounded-lg border text-sm font-medium transition-all capitalize ${
                      formData.theme === theme
                        ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-400'
                        : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {theme}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-sm text-slate-400 mb-2">Status</label>
              <div className="flex gap-2">
                <button
                  onClick={() => setFormData({ ...formData, enabled: true })}
                  className={`flex-1 px-4 py-2 rounded-lg border text-sm font-medium transition-all ${
                    formData.enabled
                      ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-400'
                      : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  Enabled
                </button>
                <button
                  onClick={() => setFormData({ ...formData, enabled: false })}
                  className={`flex-1 px-4 py-2 rounded-lg border text-sm font-medium transition-all ${
                    !formData.enabled
                      ? 'bg-red-500/20 border-red-500/50 text-red-400'
                      : 'bg-slate-800/50 border-slate-700 text-slate-400 hover:text-white'
                  }`}
                >
                  Disabled
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Servers */}
        <div className="lg:col-span-2 bg-slate-900/60 border border-slate-700/50 rounded-xl p-6">
          <h2 className="text-lg font-semibold text-white mb-4">
            Servers to Display
            <span className="ml-2 text-sm text-slate-400 font-normal">
              ({formData.servers.length} selected)
            </span>
          </h2>
          
          {servers.length === 0 ? (
            <p className="text-slate-400">No servers available. Add servers to your account first.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {servers.map((server) => (
                <button
                  key={server.id}
                  onClick={() => toggleServer(server.id)}
                  className={`flex items-center gap-3 p-3 rounded-lg border text-left transition-all ${
                    formData.servers.includes(server.id)
                      ? 'bg-cyan-500/10 border-cyan-500/50'
                      : 'bg-slate-800/30 border-slate-700 hover:border-slate-600'
                  }`}
                >
                  <div className={`w-5 h-5 rounded border-2 flex items-center justify-center ${
                    formData.servers.includes(server.id)
                      ? 'bg-cyan-500 border-cyan-500'
                      : 'border-slate-600'
                  }`}>
                    {formData.servers.includes(server.id) && (
                      <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                      </svg>
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-white font-medium truncate">{server.name || server.hostname}</div>
                    <div className="text-xs text-slate-500 truncate">{server.hostname}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Quick Links */}
      <div className="flex gap-4 pt-4">
        <Link
          href={`/dashboard/status/${pageId}`}
          className="text-cyan-400 hover:text-cyan-300 text-sm"
        >
          Manage Incidents →
        </Link>
      </div>
    </div>
  )
}
