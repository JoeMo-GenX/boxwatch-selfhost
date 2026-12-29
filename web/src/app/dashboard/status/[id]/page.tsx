'use client'

import { API_BASE, APP_ORIGIN } from '@/lib/config'

import { useEffect, useState } from 'react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { ArrowLeft, Plus, ExternalLink } from 'lucide-react'

interface StatusPage {
  id: string
  slug: string
  name: string
  servers: string[]
}

interface Incident {
  id: string
  title: string
  status: 'investigating' | 'identified' | 'monitoring' | 'resolved'
  severity: 'minor' | 'major' | 'critical'
  message: string
  affected_servers: string[]
  created_at: string
  resolved_at: string | null
}

export default function ManageIncidentsPage() {
  const params = useParams()
  const router = useRouter()
  const pageId = params.id as string

  const [statusPage, setStatusPage] = useState<StatusPage | null>(null)
  const [incidents, setIncidents] = useState<Incident[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  
  const [formData, setFormData] = useState({
    title: '',
    status: 'investigating' as 'investigating' | 'identified' | 'monitoring' | 'resolved',
    severity: 'minor' as 'minor' | 'major' | 'critical',
    message: '',
    affected_servers: [] as string[]
  })

  const [updateForm, setUpdateForm] = useState({
    incidentId: '',
    status: 'investigating' as 'investigating' | 'identified' | 'monitoring' | 'resolved',
    message: ''
  })
  const [showUpdate, setShowUpdate] = useState(false)

  const API_URL = API_BASE
  const STATUS_URL = `${APP_ORIGIN}/status`

  useEffect(() => {
    fetchData()
  }, [pageId])

  const fetchData = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')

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
      setStatusPage(pageData.status_page)

      // Get incidents (we'll fetch from public API to get all data including updates)
      const incidentsResponse = await fetch(`${API_URL}/status/${pageData.status_page.slug}`)
      
      if (incidentsResponse.ok) {
        const incidentsData = await incidentsResponse.json()
        setIncidents([
          ...incidentsData.active_incidents,
          ...incidentsData.past_incidents
        ])
      }
    } catch (err) {
      console.error('Failed to fetch data:', err)
      setError('Failed to load status page')
    } finally {
      setLoading(false)
    }
  }

  const handleCreateIncident = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/status-pages/${pageId}/incidents`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to create incident')
      }

      setSuccess('Incident created successfully!')
      setShowCreate(false)
      setFormData({
        title: '',
        status: 'investigating',
        severity: 'minor',
        message: '',
        affected_servers: []
      })
      fetchData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create incident')
    }
  }

  const handleAddUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setSuccess(null)

    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/status-pages/incidents/${updateForm.incidentId}/updates`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          status: updateForm.status,
          message: updateForm.message
        }),
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Failed to add update')
      }

      setSuccess('Update added successfully!')
      setShowUpdate(false)
      setUpdateForm({
        incidentId: '',
        status: 'investigating',
        message: ''
      })
      fetchData()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to add update')
    }
  }

  const openUpdateForm = (incidentId: string, currentStatus: string) => {
    setUpdateForm({
      incidentId,
      status: currentStatus as any,
      message: ''
    })
    setShowUpdate(true)
  }

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleString('en-US', { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
        <div className="text-gray-600 dark:text-gray-400">Loading...</div>
      </div>
    )
  }

  if (!statusPage) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
        <div className="text-red-600">Status page not found</div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-8">
      <div className="max-w-6xl mx-auto">
        <div className="mb-6">
          <Link
            href="/dashboard/status"
            className="inline-flex items-center gap-2 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white mb-4"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Status Pages
          </Link>
          
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                {statusPage.name}
              </h1>
              <a
                href={`${STATUS_URL}/${statusPage.slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 mt-1"
              >
                View public page
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <button
              onClick={() => setShowCreate(true)}
              className="flex items-center gap-2 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Plus className="w-4 h-4" />
              New Incident
            </button>
          </div>
        </div>

        {/* Messages */}
        {error && (
          <div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 px-4 py-3 rounded-lg mb-4">
            {error}
          </div>
        )}

        {success && (
          <div className="bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 text-green-800 dark:text-green-200 px-4 py-3 rounded-lg mb-4">
            {success}
          </div>
        )}

        {/* Create incident form */}
        {showCreate && (
          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
              Create Incident
            </h2>
            <form onSubmit={handleCreateIncident} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Title *
                </label>
                <input
                  type="text"
                  value={formData.title}
                  onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  placeholder="Database connectivity issues"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Severity *
                  </label>
                  <select
                    value={formData.severity}
                    onChange={(e) => setFormData({ ...formData, severity: e.target.value as any })}
                    className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  >
                    <option value="minor">Minor</option>
                    <option value="major">Major</option>
                    <option value="critical">Critical</option>
                  </select>
                </div>

                <div>
                  <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                    Status *
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  >
                    <option value="investigating">Investigating</option>
                    <option value="identified">Identified</option>
                    <option value="monitoring">Monitoring</option>
                    <option value="resolved">Resolved</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Message *
                </label>
                <textarea
                  value={formData.message}
                  onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  placeholder="We are investigating reports of database connectivity issues..."
                  rows={3}
                  required
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Create Incident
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

        {/* Add update form */}
        {showUpdate && (
          <div className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6 mb-6">
            <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">
              Add Incident Update
            </h2>
            <form onSubmit={handleAddUpdate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Status *
                </label>
                <select
                  value={updateForm.status}
                  onChange={(e) => setUpdateForm({ ...updateForm, status: e.target.value as any })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                >
                  <option value="investigating">Investigating</option>
                  <option value="identified">Identified</option>
                  <option value="monitoring">Monitoring</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
                  Update Message *
                </label>
                <textarea
                  value={updateForm.message}
                  onChange={(e) => setUpdateForm({ ...updateForm, message: e.target.value })}
                  className="w-full px-3 py-2 bg-white dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded-lg text-gray-900 dark:text-white"
                  placeholder="The issue has been identified and a fix is being deployed..."
                  rows={3}
                  required
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Add Update
                </button>
                <button
                  type="button"
                  onClick={() => setShowUpdate(false)}
                  className="px-4 py-2 bg-gray-200 dark:bg-gray-700 text-gray-700 dark:text-gray-300 rounded-lg hover:bg-gray-300 dark:hover:bg-gray-600 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Incidents list */}
        {incidents.length === 0 ? (
          <div className="text-center py-12 bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700">
            <p className="text-gray-600 dark:text-gray-400 mb-4">
              No incidents yet. Create one when you need to communicate service issues.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {incidents.map((incident) => (
              <div
                key={incident.id}
                className="bg-white dark:bg-gray-800 rounded-lg border border-gray-200 dark:border-gray-700 p-6"
              >
                <div className="flex items-start justify-between mb-3">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900 dark:text-white mb-1">
                      {incident.title}
                    </h3>
                    <div className="flex gap-2 mb-2">
                      <span className={`text-xs font-medium px-2 py-1 rounded ${
                        incident.severity === 'critical' ? 'bg-red-100 dark:bg-red-900/20 text-red-800 dark:text-red-200' :
                        incident.severity === 'major' ? 'bg-orange-100 dark:bg-orange-900/20 text-orange-800 dark:text-orange-200' :
                        'bg-yellow-100 dark:bg-yellow-900/20 text-yellow-800 dark:text-yellow-200'
                      }`}>
                        {incident.severity.toUpperCase()}
                      </span>
                      <span className={`text-xs font-medium px-2 py-1 rounded ${
                        incident.status === 'resolved' ? 'bg-green-100 dark:bg-green-900/20 text-green-800 dark:text-green-200' :
                        'bg-blue-100 dark:bg-blue-900/20 text-blue-800 dark:text-blue-200'
                      }`}>
                        {incident.status.toUpperCase()}
                      </span>
                    </div>
                  </div>
                  {incident.status !== 'resolved' && (
                    <button
                      onClick={() => openUpdateForm(incident.id, incident.status)}
                      className="text-sm bg-blue-600 text-white px-3 py-1 rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      Add Update
                    </button>
                  )}
                </div>

                <p className="text-sm text-gray-600 dark:text-gray-400 mb-2">
                  {incident.message}
                </p>

                <p className="text-xs text-gray-500 dark:text-gray-500">
                  Created {formatDate(incident.created_at)}
                  {incident.resolved_at && ` • Resolved ${formatDate(incident.resolved_at)}`}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
