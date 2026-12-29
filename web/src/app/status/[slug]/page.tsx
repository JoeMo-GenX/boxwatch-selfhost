import { AlertTriangle, CheckCircle2, XCircle, Clock, Activity } from 'lucide-react'
import { notFound } from 'next/navigation'

interface StatusPageData {
  slug: string
  name: string
  description: string | null
  logo_url: string | null
  theme: 'dark' | 'light'
  overall_status: 'operational' | 'minor_issues' | 'partial_outage' | 'major_outage'
}

interface Server {
  id: string
  name: string
  status: 'online' | 'offline'
  metrics: {
    cpu?: string
    memory?: string
    disk?: string
  }
  uptime_chart: Array<{
    date: string
    uptime: string
  }>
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
  updates: Array<{
    status: string
    message: string
    created_at: string
  }>
}

interface StatusResponse {
  status_page: StatusPageData
  servers: Server[]
  active_incidents: Incident[]
  past_incidents: Incident[]
}

async function getStatusPage(slug: string): Promise<StatusResponse | null> {
  // This page renders on the server, so it talks to the API over the internal network.
  const API_URL = process.env.INTERNAL_API_URL || 'http://api:3001'
  
  try {
    const response = await fetch(`${API_URL}/status/${slug}`, {
      cache: 'no-store'
    })
    
    if (!response.ok) {
      return null
    }
    
    return response.json()
  } catch (error) {
    console.error('Failed to fetch status page:', error)
    return null
  }
}

export default async function PublicStatusPage({ 
  params 
}: { 
  params: Promise<{ slug: string }> 
}) {
  const data = await getStatusPage((await params).slug)
  
  if (!data) {
    notFound()
  }

  const isDark = data.status_page.theme === 'dark'
  
  // Color schemes
  const colors = isDark ? {
    bg: '#0f172a',           // slate-900
    bgCard: '#1e293b',       // slate-800
    bgCardHover: '#334155',  // slate-700
    border: '#334155',       // slate-700
    text: '#f1f5f9',         // slate-100
    textSecondary: '#94a3b8', // slate-400
    textMuted: '#64748b',    // slate-500
    accent: '#22d3ee',       // cyan-400
    accentGreen: '#34d399',  // emerald-400
  } : {
    bg: '#f8fafc',           // slate-50
    bgCard: '#ffffff',       // white
    bgCardHover: '#f1f5f9',  // slate-100
    border: '#e2e8f0',       // slate-200
    text: '#0f172a',         // slate-900
    textSecondary: '#475569', // slate-600
    textMuted: '#64748b',    // slate-500
    accent: '#0891b2',       // cyan-600
    accentGreen: '#059669',  // emerald-600
  }

  const containerStyle = {
    backgroundColor: colors.bg,
    color: colors.text,
    minHeight: '100vh',
    position: 'fixed' as const,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'auto'
  }

  const getStatusBanner = () => {
    const { overall_status } = data.status_page

    switch (overall_status) {
      case 'operational':
        return {
          bg: isDark ? 'rgba(16, 185, 129, 0.1)' : 'rgba(16, 185, 129, 0.1)',
          border: '#10b981',
          text: isDark ? '#34d399' : '#059669',
          icon: <CheckCircle2 className="w-6 h-6" />,
          message: 'All Systems Operational'
        }
      case 'minor_issues':
        return {
          bg: isDark ? 'rgba(234, 179, 8, 0.1)' : 'rgba(234, 179, 8, 0.1)',
          border: '#eab308',
          text: isDark ? '#fbbf24' : '#ca8a04',
          icon: <AlertTriangle className="w-6 h-6" />,
          message: 'Minor Issues Detected'
        }
      case 'partial_outage':
        return {
          bg: isDark ? 'rgba(249, 115, 22, 0.1)' : 'rgba(249, 115, 22, 0.1)',
          border: '#f97316',
          text: isDark ? '#fb923c' : '#ea580c',
          icon: <AlertTriangle className="w-6 h-6" />,
          message: 'Partial System Outage'
        }
      case 'major_outage':
        return {
          bg: isDark ? 'rgba(239, 68, 68, 0.1)' : 'rgba(239, 68, 68, 0.1)',
          border: '#ef4444',
          text: isDark ? '#f87171' : '#dc2626',
          icon: <XCircle className="w-6 h-6" />,
          message: 'Major System Outage'
        }
      default:
        return {
          bg: isDark ? 'rgba(16, 185, 129, 0.1)' : 'rgba(16, 185, 129, 0.1)',
          border: '#10b981',
          text: isDark ? '#34d399' : '#059669',
          icon: <CheckCircle2 className="w-6 h-6" />,
          message: 'All Systems Operational'
        }
    }
  }

  const statusBanner = getStatusBanner()

  const formatDate = (dateString: string) => {
    const date = new Date(dateString)
    return date.toLocaleDateString('en-US', { 
      month: 'short', 
      day: 'numeric', 
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const formatRelativeTime = (dateString: string) => {
    const date = new Date(dateString)
    const now = new Date()
    const diffMs = now.getTime() - date.getTime()
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMins / 60)
    const diffDays = Math.floor(diffHours / 24)
    
    if (diffMins < 1) return 'Just now'
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    return `${diffDays}d ago`
  }

  const getSeverityStyles = (severity: string) => {
    switch (severity) {
      case 'critical': return { bg: 'rgba(239, 68, 68, 0.2)', text: isDark ? '#f87171' : '#dc2626' }
      case 'major': return { bg: 'rgba(249, 115, 22, 0.2)', text: isDark ? '#fb923c' : '#ea580c' }
      case 'minor': return { bg: 'rgba(234, 179, 8, 0.2)', text: isDark ? '#fbbf24' : '#ca8a04' }
      default: return { bg: 'rgba(100, 116, 139, 0.2)', text: colors.textSecondary }
    }
  }

  const getIncidentStatusStyles = (status: string) => {
    switch (status) {
      case 'investigating': return { bg: 'rgba(239, 68, 68, 0.2)', text: isDark ? '#f87171' : '#dc2626' }
      case 'identified': return { bg: 'rgba(249, 115, 22, 0.2)', text: isDark ? '#fb923c' : '#ea580c' }
      case 'monitoring': return { bg: 'rgba(59, 130, 246, 0.2)', text: isDark ? '#60a5fa' : '#2563eb' }
      case 'resolved': return { bg: 'rgba(16, 185, 129, 0.2)', text: isDark ? '#34d399' : '#059669' }
      default: return { bg: 'rgba(100, 116, 139, 0.2)', text: colors.textSecondary }
    }
  }

  // Calculate overall uptime
  const calculateOverallUptime = () => {
    if (data.servers.length === 0) return '100.0'
    
    let totalUptime = 0
    let count = 0
    
    data.servers.forEach(server => {
      if (server.uptime_chart && server.uptime_chart.length > 0) {
        server.uptime_chart.forEach(day => {
          totalUptime += parseFloat(day.uptime)
          count++
        })
      }
    })
    
    return count > 0 ? (totalUptime / count).toFixed(2) : '100.0'
  }

  return (
    <div style={containerStyle}>
      <div style={{ maxWidth: '1000px', margin: '0 auto', padding: '48px 24px' }}>
        
        {/* Header */}
        <div style={{ textAlign: 'center', marginBottom: '48px' }}>
          {data.status_page.logo_url && (
            <img 
              src={data.status_page.logo_url} 
              alt={data.status_page.name}
              style={{ height: '48px', margin: '0 auto 24px' }}
            />
          )}
          <p style={{ 
            color: colors.textMuted, 
            fontSize: '14px', 
            textTransform: 'uppercase', 
            letterSpacing: '0.1em',
            marginBottom: '8px'
          }}>
            Status Page for
          </p>
          <h1 style={{ 
            fontSize: '36px', 
            fontWeight: 700, 
            color: colors.text,
            marginBottom: '12px'
          }}>
            {data.status_page.name}
          </h1>
          {data.status_page.description && (
            <p style={{ color: colors.textSecondary, fontSize: '16px', maxWidth: '600px', margin: '0 auto' }}>
              {data.status_page.description}
            </p>
          )}
        </div>

        {/* Status Banner */}
        <div style={{
          background: statusBanner.bg,
          borderLeft: `4px solid ${statusBanner.border}`,
          borderRadius: '8px',
          padding: '20px 24px',
          marginBottom: '32px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', color: statusBanner.text }}>
            {statusBanner.icon}
            <span style={{ fontSize: '18px', fontWeight: 600 }}>{statusBanner.message}</span>
          </div>
          <div style={{ 
            color: colors.textSecondary, 
            fontSize: '14px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Activity className="w-4 h-4" />
            <span>{calculateOverallUptime()}% uptime</span>
          </div>
        </div>

        {/* Active Incidents */}
        {data.active_incidents.length > 0 && (
          <div style={{ marginBottom: '32px' }}>
            <h2 style={{ 
              fontSize: '20px', 
              fontWeight: 600, 
              color: colors.text, 
              marginBottom: '16px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <AlertTriangle className="w-5 h-5" style={{ color: '#f97316' }} />
              Active Incidents
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {data.active_incidents.map((incident) => {
                const severityStyles = getSeverityStyles(incident.severity)
                const statusStyles = getIncidentStatusStyles(incident.status)
                return (
                  <div key={incident.id} style={{
                    backgroundColor: colors.bgCard,
                    border: `1px solid ${colors.border}`,
                    borderRadius: '12px',
                    padding: '20px',
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '12px' }}>
                      <h3 style={{ fontSize: '16px', fontWeight: 600, color: colors.text }}>{incident.title}</h3>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <span style={{ 
                          fontSize: '12px', 
                          fontWeight: 500, 
                          padding: '4px 8px', 
                          borderRadius: '4px',
                          backgroundColor: severityStyles.bg,
                          color: severityStyles.text,
                          textTransform: 'uppercase'
                        }}>
                          {incident.severity}
                        </span>
                        <span style={{ 
                          fontSize: '12px', 
                          fontWeight: 500, 
                          padding: '4px 8px', 
                          borderRadius: '4px',
                          backgroundColor: statusStyles.bg,
                          color: statusStyles.text,
                          textTransform: 'uppercase'
                        }}>
                          {incident.status}
                        </span>
                      </div>
                    </div>
                    <div style={{ borderLeft: `2px solid ${colors.border}`, paddingLeft: '16px' }}>
                      {incident.updates.map((update, idx) => (
                        <div key={idx} style={{ marginBottom: idx < incident.updates.length - 1 ? '12px' : 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
                            <span style={{ fontSize: '12px', color: colors.textMuted }}>{formatDate(update.created_at)}</span>
                            {update.status && (
                              <span style={{ 
                                fontSize: '11px', 
                                fontWeight: 500,
                                color: getIncidentStatusStyles(update.status).text,
                                textTransform: 'uppercase'
                              }}>
                                {update.status}
                              </span>
                            )}
                          </div>
                          <p style={{ fontSize: '14px', color: colors.textSecondary }}>{update.message}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Services Table */}
        <div style={{ marginBottom: '32px' }}>
          <h2 style={{ 
            fontSize: '20px', 
            fontWeight: 600, 
            color: colors.text, 
            marginBottom: '16px',
            display: 'flex',
            alignItems: 'center',
            gap: '8px'
          }}>
            <Activity className="w-5 h-5" style={{ color: colors.accent }} />
            Services
          </h2>
          
          <div style={{
            backgroundColor: colors.bgCard,
            border: `1px solid ${colors.border}`,
            borderRadius: '12px',
            overflow: 'hidden'
          }}>
            {/* Table Header */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 120px 200px',
              padding: '12px 20px',
              backgroundColor: isDark ? 'rgba(51, 65, 85, 0.3)' : 'rgba(241, 245, 249, 0.8)',
              borderBottom: `1px solid ${colors.border}`,
              fontSize: '12px',
              fontWeight: 600,
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
              color: colors.textMuted
            }}>
              <div>Service</div>
              <div style={{ textAlign: 'center' }}>Status</div>
              <div style={{ textAlign: 'right' }}>Uptime (90 days)</div>
            </div>
            
            {/* Table Rows */}
            {data.servers.map((server, index) => {
              const isOnline = server.status === 'online'
              const uptimePercent = server.uptime_chart && server.uptime_chart.length > 0
                ? (server.uptime_chart.reduce((acc, day) => acc + parseFloat(day.uptime), 0) / server.uptime_chart.length).toFixed(2)
                : '100.00'
              
              return (
                <div key={server.id} style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 120px 200px',
                  padding: '16px 20px',
                  borderBottom: index < data.servers.length - 1 ? `1px solid ${colors.border}` : 'none',
                  alignItems: 'center',
                  transition: 'background-color 0.2s',
                }}>
                  {/* Service Name */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <div style={{
                      width: '10px',
                      height: '10px',
                      borderRadius: '50%',
                      backgroundColor: isOnline ? '#10b981' : '#ef4444',
                      boxShadow: isOnline ? '0 0 8px rgba(16, 185, 129, 0.5)' : '0 0 8px rgba(239, 68, 68, 0.5)'
                    }} />
                    <span style={{ fontWeight: 500, color: colors.text }}>{server.name}</span>
                  </div>
                  
                  {/* Status */}
                  <div style={{ textAlign: 'center' }}>
                    <span style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                      padding: '4px 12px',
                      borderRadius: '20px',
                      fontSize: '13px',
                      fontWeight: 500,
                      backgroundColor: isOnline ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                      color: isOnline ? (isDark ? '#34d399' : '#059669') : (isDark ? '#f87171' : '#dc2626')
                    }}>
                      {isOnline ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <XCircle className="w-4 h-4" />
                      )}
                      {isOnline ? 'Operational' : 'Offline'}
                    </span>
                  </div>
                  
                  {/* Uptime Bar */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: '12px', justifyContent: 'flex-end' }}>
                    <div style={{ 
                      display: 'flex', 
                      gap: '2px', 
                      height: '24px',
                      flex: 1,
                      maxWidth: '120px'
                    }}>
                      {server.uptime_chart && server.uptime_chart.slice(-30).map((day, idx) => {
                        const uptime = parseFloat(day.uptime)
                        let color = '#10b981' // green
                        if (uptime < 99) color = '#eab308' // yellow
                        if (uptime < 95) color = '#f97316' // orange
                        if (uptime < 50) color = '#ef4444' // red
                        
                        return (
                          <div
                            key={idx}
                            style={{
                              flex: 1,
                              backgroundColor: color,
                              borderRadius: '2px',
                              opacity: uptime > 0 ? 1 : 0.2
                            }}
                            title={`${new Date(day.date).toLocaleDateString()}: ${day.uptime}%`}
                          />
                        )
                      })}
                    </div>
                    <span style={{ 
                      fontSize: '14px', 
                      fontWeight: 600, 
                      color: parseFloat(uptimePercent) >= 99 ? (isDark ? '#34d399' : '#059669') : colors.textSecondary,
                      minWidth: '60px',
                      textAlign: 'right'
                    }}>
                      {uptimePercent}%
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* Past Incidents */}
        {data.past_incidents.length > 0 && (
          <div style={{ marginBottom: '32px' }}>
            <h2 style={{ 
              fontSize: '20px', 
              fontWeight: 600, 
              color: colors.text, 
              marginBottom: '16px',
              display: 'flex',
              alignItems: 'center',
              gap: '8px'
            }}>
              <Clock className="w-5 h-5" style={{ color: colors.textMuted }} />
              Past Incidents
            </h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {data.past_incidents.map((incident) => (
                <div key={incident.id} style={{
                  backgroundColor: colors.bgCard,
                  border: `1px solid ${colors.border}`,
                  borderRadius: '12px',
                  padding: '16px 20px',
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <div>
                      <h3 style={{ fontSize: '15px', fontWeight: 500, color: colors.text, marginBottom: '4px' }}>
                        {incident.title}
                      </h3>
                      <p style={{ fontSize: '13px', color: colors.textMuted }}>
                        {formatDate(incident.created_at)}
                        {incident.resolved_at && ` — Resolved ${formatRelativeTime(incident.resolved_at)}`}
                      </p>
                    </div>
                    <span style={{
                      fontSize: '12px',
                      fontWeight: 500,
                      padding: '4px 10px',
                      borderRadius: '4px',
                      backgroundColor: 'rgba(16, 185, 129, 0.15)',
                      color: isDark ? '#34d399' : '#059669',
                      textTransform: 'uppercase'
                    }}>
                      Resolved
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Footer */}
        <div style={{ 
          textAlign: 'center', 
          paddingTop: '32px', 
          borderTop: `1px solid ${colors.border}` 
        }}>
          <p style={{ fontSize: '13px', color: colors.textMuted }}>
            Powered by{' '}
            <a 
              href="https://boxwatch.app" 
              style={{ color: colors.accent, textDecoration: 'none' }}
              target="_blank"
              rel="noopener noreferrer"
            >
              BoxWatch
            </a>
          </p>
        </div>
      </div>
    </div>
  )
}
