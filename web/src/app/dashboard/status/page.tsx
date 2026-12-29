'use client'

import { API_BASE, APP_ORIGIN } from '@/lib/config'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Plus, ExternalLink, Edit, Trash2, AlertCircle, CheckCircle } from 'lucide-react'

interface StatusPage {
  id: string
  slug: string
  name: string
  description: string | null
  logo_url: string | null
  servers: string[]
  theme: 'dark' | 'light'
  enabled: boolean
  created_at: string
}

interface Server {
  id: string
  name: string
  hostname: string
}

export default function StatusPagesPage() {
  const [statusPages, setStatusPages] = useState<StatusPage[]>([])
  const [servers, setServers] = useState<Server[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [plan, setPlan] = useState('hobby')
  const [limit, setLimit] = useState(0)
  const [formData, setFormData] = useState({
    slug: '',
    name: '',
    description: '',
    logo_url: '',
    servers: [] as string[],
    theme: 'dark' as 'dark' | 'light'
  })
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)

  const API_URL = API_BASE
  const STATUS_URL = `${APP_ORIGIN}/status`

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      
      // Get user plan
      const userResponse = await fetch(`${API_URL}/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })
      
      if (userResponse.ok) {
        const userData = await userResponse.json()
        setPlan(userData.user.plan)
        
        const limits: Record<string, number> = {
          hobby: 0,
          pro: 3,
          team: 10,
          scale: 999
        }
        setLimit(limits[userData.user.plan] || 0)
      }

      // Get status pages
      const pagesResponse = await fetch(`${API_URL}/status-pages`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (pagesResponse.ok) {
        const pagesData = await pagesResponse.json()
        setStatusPages(pagesData.status_pages)
      }

      // Get servers for selection
      const serversResponse = await fetch(`${API_URL}/servers`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (serversResponse.ok) {
        const serversData = await serversResponse.json()
        setServers(serversData.servers)
      }
    } catch (err) {
      console.error('Failed to fetch data:', err)
      setError('Failed to load status pages')
    } finally {
      setLoading(false)
    }
  }

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/status-pages`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to create status page')
      }

      setSuccess('Status page created successfully!')
      setShowCreate(false)
      setFormData({
        slug: '',
        name: '',
        description: '',
        logo_url: '',
        servers: [],
        theme: 'dark'
      })
      fetchData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create status page')
    }
  }

  const handleDelete = async (id: string) => {
    if (!confirm('Are you sure you want to delete this status page?')) {
      return
    }

    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/status-pages/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) {
        throw new Error('Failed to delete status page')
      }

      setSuccess('Status page deleted')
      fetchData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete status page')
    }
  }

  const toggleServerSelection = (serverId: string) => {
    setFormData(prev => ({
      ...prev,
      servers: prev.servers.includes(serverId)
        ? prev.servers.filter(id => id !== serverId)
        : [...prev.servers, serverId]
    }))
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
        <div className="text-gray-600 dark:text-gray-400">Loading...</div>
      </div>
    )
  }

  // Show upgrade CTA for hobby users
  if (limit === 0) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
        <div className="max-w-4xl mx-auto">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-6">
            Public Status Pages
          </h1>

          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-8 text-center">
            <AlertCircle className="w-12 h-12 text-blue-600 dark:text-blue-400 mx-auto mb-4" />
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-2">
              Status Pages
            </h2>
            <p className="text-gray-700 dark:text-gray-300 mb-6">
              Status pages are included with your account.
            </p>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
      <div className="max-w-6xl mx-auto">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
            Public Status Pages
          </h1>
          {statusPages.length < limit && (
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Plus className="w-4 h-4" />
              New Status Page
            </button>
          )}
        </div>

        {/* Messages */}
        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-800 dark:text-green-200 px-4 py-3 rounded-lg mb-4 flex items-center gap-2">
            <CheckCircle className="w-4 h-4" />
            {success}
          </div>
        )}

        {/* Limit info */}
        <div className="bg-gray-100 dark:bg-gray-800 rounded-lg p-4 mb-6">
          <p className="text-sm text-gray-600 dark:text-gray-400">
            You can create up to <strong>{limit}</strong> status pages on your <strong className="capitalize">{plan}</strong> plan.
            Currently using <strong>{statusPages.length}</strong> of {limit}.
          </p>
        </div>

        {/* Create form */}
        {showCreate && (
          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
              Create Status Page
            </h2>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Slug (URL path) *
                </label>
                <div className="flex items-center gap-2">
                  <span className="text-sm text-gray-500 dark:text-gray-400">
                    {STATUS_URL}/
                  </span>
                  <input
                    type="text"
                    value={formData.slug}
                    onChange={(e) => setFormData({ ...formData, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                    className="flex-1 px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                    placeholder="acme-corp"
                    required
                  />
                </div>
                <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                  Lowercase letters, numbers, and hyphens only
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Name *
                </label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  placeholder="ACME Corp Status"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Description
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  placeholder="Real-time status for ACME Corp services"
                  rows={2}
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Logo URL
                </label>
                <input
                  type="url"
                  value={formData.logo_url}
                  onChange={(e) => setFormData({ ...formData, logo_url: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  placeholder="https://example.com/logo.png"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">
                  Servers to Display
                </label>
                <div className="space-y-2">
                  {servers.map((server) => (
                    <label key={server.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={formData.servers.includes(server.id)}
                        onChange={() => toggleServerSelection(server.id)}
                        className="w-4 h-4 text-blue-600 rounded"
                      />
                      <span className="text-gray-900 dark:text-white">
                        {server.name || server.hostname}
                      </span>
                    </label>
                  ))}
                </div>
                {servers.length === 0 && (
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    No servers available. Add servers first.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Theme
                </label>
                <select
                  value={formData.theme}
                  onChange={(e) => setFormData({ ...formData, theme: e.target.value as 'dark' | 'light' })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                >
                  <option value="dark">Dark</option>
                  <option value="light">Light</option>
                </select>
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Create Status Page
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Status pages list */}
        {statusPages.length === 0 ? (
          <div className="text-center py-12 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <p className="text-gray-600 dark:text-gray-400 mb-4">
              No status pages yet. Create one to share your server status publicly.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {statusPages.map((page) => (
              <div
                key={page.id}
                className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6"
              >
                <div className="flex items-start justify-between mb-4">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
                      {page.name}
                    </h3>
                    <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                      {page.description || 'No description'}
                    </p>
                    <a
                      href={`${STATUS_URL}/${page.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1"
                    >
                      {STATUS_URL}/{page.slug}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  <div className="flex gap-2">
                    <Link
                      href={`/dashboard/status/${page.id}/edit`}
                      className="p-2 text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 rounded-lg transition-colors"
                      title="Edit status page"
                    >
                      <Edit className="w-4 h-4" />
                    </Link>
                    <button
                      onClick={() => handleDelete(page.id)}
                      className="p-2 text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex items-center gap-4 text-sm text-gray-600 dark:text-gray-400">
                  <span>{page.servers.length} servers</span>
                  <span>•</span>
                  <span className="capitalize">{page.theme} theme</span>
                  <span>•</span>
                  <span>{page.enabled ? 'Enabled' : 'Disabled'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
