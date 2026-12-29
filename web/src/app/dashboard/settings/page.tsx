'use client'

import { API_BASE, APP_ORIGIN } from '@/lib/config'

import { useEffect, useState } from 'react'
import { Copy, Check, Key, User, AlertTriangle, CheckCircle2, Webhook } from 'lucide-react'
import TwoFactorSettings from '@/components/TwoFactorSettings'
import { authGet, authPatch } from '@/lib/auth'

interface UserData {
  id: number
  email: string
  plan: string
  email_verified: boolean
  api_key?: string
  created_at: string
  monthly_report?: boolean
  last_report_sent?: string
  alert_mode?: 'immediate' | 'digest'
  two_factor_enabled?: boolean
  digest_frequency?: 'none' | 'weekly' | 'monthly' | 'both'
}

export default function SettingsPage() {
  const [user, setUser] = useState<UserData | null>(null)
  const [loading, setLoading] = useState(true)
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState('')
  const [regenerating, setRegenerating] = useState(false)
  const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false)
  const [copiedInstall, setCopiedInstall] = useState(false)

  // Webhook states
  const [slackWebhook, setSlackWebhook] = useState('')
  const [discordWebhook, setDiscordWebhook] = useState('')
  const [savingWebhooks, setSavingWebhooks] = useState(false)
  const [testingSlack, setTestingSlack] = useState(false)
  const [testingDiscord, setTestingDiscord] = useState(false)
  const [webhookSuccess, setWebhookSuccess] = useState('')

  // Digest frequency state
  const [digestFrequency, setDigestFrequency] = useState<'none' | 'weekly' | 'monthly' | 'both'>('monthly')
  const [savingDigestFrequency, setSavingDigestFrequency] = useState(false)
  const [sendingTestReport, setSendingTestReport] = useState(false)
  const [sendingTestWeekly, setSendingTestWeekly] = useState(false)

  // Alert notification mode
  const [alertMode, setAlertMode] = useState<'immediate' | 'digest'>('immediate')
  const [savingAlertMode, setSavingAlertMode] = useState(false)

  const API_URL = API_BASE

  const [showDeleteAccount, setShowDeleteAccount] = useState(false)
  const [deleteConfirmText, setDeleteConfirmText] = useState('')
  const [deletingAccount, setDeletingAccount] = useState(false)

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== 'DELETE') return
    setDeletingAccount(true)
    setError('')
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/account`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` },
      })
      if (!response.ok) throw new Error('Failed to delete account')
      localStorage.removeItem('boxwatch_token')
      window.location.href = '/'
    } catch (e) {
      setError('Could not delete your account. Please try again or contact support.')
      setDeletingAccount(false)
    }
  }

  useEffect(() => {
    loadUser()
  }, [])

  const loadUser = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/auth/me`, {
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) {
        throw new Error('Failed to load user data')
      }

      const data = await response.json()
      setUser(data.user)
      setSlackWebhook(data.user.slack_webhook || '')
      setDiscordWebhook(data.user.discord_webhook || '')
      setAlertMode(data.user.alert_mode || 'immediate')
      // Map digest_frequency from API; fall back to legacy monthly_report field
      if (data.user.digest_frequency) {
        setDigestFrequency(data.user.digest_frequency)
      } else if (data.user.monthly_report === false) {
        setDigestFrequency('none')
      } else {
        setDigestFrequency('monthly')
      }
    } catch (err) {
      console.error('Failed to load user:', err)
      setError('Failed to load user data')
    } finally {
      setLoading(false)
    }
  }

  const copyApiKey = async () => {
    if (user?.api_key) {
      await navigator.clipboard.writeText(user.api_key)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  const copyInstallCommand = async () => {
    if (user?.api_key) {
      const cmd = `curl -sSL ${APP_ORIGIN}/install.sh | BOXWATCH_KEY=${user.api_key} bash`
      await navigator.clipboard.writeText(cmd)
      setCopiedInstall(true)
      setTimeout(() => setCopiedInstall(false), 2000)
    }
  }

  const regenerateKey = async () => {
    if (!confirm('Replace your account key? Every server using the current key stops reporting until you run the install command again on it.')) return
    setRegenerating(true)
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/auth/regenerate-key`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
      })

      if (!response.ok) throw new Error('Failed to regenerate key')

      const data = await response.json()
      setUser({ ...user!, api_key: data.api_key })
      setShowRegenerateConfirm(false)
    } catch (err) {
      console.error('Failed to regenerate key:', err)
      alert('Failed to regenerate API key')
    } finally {
      setRegenerating(false)
    }
  }

  const saveWebhooks = async () => {
    setSavingWebhooks(true)
    setWebhookSuccess('')
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/auth/webhooks`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          slack_webhook: slackWebhook,
          discord_webhook: discordWebhook,
        }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to save webhooks')
      }

      setWebhookSuccess('Webhooks saved successfully!')
      setTimeout(() => setWebhookSuccess(''), 3000)
    } catch (err: any) {
      alert(err.message || 'Failed to save webhooks')
    } finally {
      setSavingWebhooks(false)
    }
  }

  const testWebhook = async (platform: 'slack' | 'discord') => {
    const setTesting = platform === 'slack' ? setTestingSlack : setTestingDiscord
    const webhookUrl = platform === 'slack' ? slackWebhook : discordWebhook

    if (!webhookUrl) {
      alert(`Please enter a ${platform} webhook URL first`)
      return
    }

    setTesting(true)
    try {
      const token = localStorage.getItem('boxwatch_token')

      // Save the webhook first
      const saveResponse = await fetch(`${API_URL}/auth/webhooks`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(platform === 'slack' ? { slack_webhook: webhookUrl } : { discord_webhook: webhookUrl }),
      })

      if (!saveResponse.ok) {
        const saveData = await saveResponse.json()
        throw new Error(saveData.error || 'Failed to save webhook')
      }

      // Now test the webhook
      const response = await fetch(`${API_URL}/auth/test-webhook`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ platform }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.error || 'Failed to send test')
      }

      alert(`Test ${platform} alert sent! Check your ${platform} channel.`)
    } catch (err: any) {
      alert(err.message || `Failed to send test ${platform} alert`)
    } finally {
      setTesting(false)
    }
  }

  const handleDigestFrequencyChange = async (frequency: 'none' | 'weekly' | 'monthly' | 'both') => {
    setSavingDigestFrequency(true)
    try {
      await authPatch(`${API_URL}/auth/digest-frequency`, { frequency })
      setDigestFrequency(frequency)
      setUser(prev => prev ? { ...prev, digest_frequency: frequency } : null)
    } catch (err: any) {
      alert(err.message || 'Failed to update digest frequency')
      // revert
    } finally {
      setSavingDigestFrequency(false)
    }
  }

  const updateAlertMode = async (mode: 'immediate' | 'digest') => {
    setSavingAlertMode(true)
    try {
      const token = localStorage.getItem('boxwatch_token')
      const response = await fetch(`${API_URL}/auth/preferences`, {
        method: 'PATCH',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ alert_mode: mode }),
      })

      if (!response.ok) {
        const data = await response.json()
        throw new Error(data.error || 'Failed to update preference')
      }

      setAlertMode(mode)
      setUser({ ...user!, alert_mode: mode })
    } catch (err: any) {
      alert(err.message || 'Failed to update alert notification preference')
    } finally {
      setSavingAlertMode(false)
    }
  }

  const sendTestReport = async () => {
    setSendingTestReport(true)
    try {
      await authGet(`${API_URL}/reports/preview`)
      alert(`Test monthly report sent to ${user?.email}! Check your inbox.`)
    } catch (err: any) {
      alert(err.message || 'Failed to send test report')
    } finally {
      setSendingTestReport(false)
    }
  }

  const sendTestWeeklyDigest = async () => {
    setSendingTestWeekly(true)
    try {
      await authGet(`${API_URL}/reports/preview-weekly`)
      alert(`Test weekly digest sent to ${user?.email}! Check your inbox.`)
    } catch (err: any) {
      alert(err.message || 'Failed to send test weekly digest')
    } finally {
      setSendingTestWeekly(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="w-12 h-12 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-6 text-center">
        <p className="text-red-400">{error}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-3xl font-bold text-white mb-2">Settings</h1>
        <p className="text-slate-400">Manage your account and API keys</p>
      </div>

      {/* Account Info */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700/50 flex items-center gap-2">
          <User className="w-5 h-5 text-cyan-400" />
          <h2 className="text-lg font-semibold text-white">Account</h2>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-sm text-slate-400 mb-1">Email</label>
            <div className="px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg text-white">
              {user?.email}
            </div>
          </div>
          <div>
            <label className="block text-sm text-slate-400 mb-1">Account Status</label>
            <div className="flex items-center gap-2">
              {user?.email_verified ? (
                <span className="px-3 py-1 bg-emerald-500/20 text-emerald-400 rounded-full text-sm">
                  &#10003; Verified
                </span>
              ) : (
                <span className="px-3 py-1 bg-amber-500/20 text-amber-400 rounded-full text-sm">
                  Pending verification
                </span>
              )}
            </div>
          </div>
          <div>
            <label className="block text-sm text-slate-400 mb-1">Member Since</label>
            <div className="text-slate-300">
              {user?.created_at ? new Date(user.created_at).toLocaleDateString('en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric'
              }) : 'N/A'}
            </div>
          </div>
        </div>
      </div>
      {/* Two-Factor Authentication */}
      <TwoFactorSettings
        enabled={user?.two_factor_enabled || false}
        onStatusChange={(enabled) => setUser(u => u ? {...u, two_factor_enabled: enabled} : null)}
      />

      {/* API Key */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700/50 flex items-center gap-2">
          <Key className="w-5 h-5 text-cyan-400" />
          <h2 className="text-lg font-semibold text-white">API Key</h2>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-400">
            Use this key to authenticate the BoxWatch agent on your servers.
          </p>

          {/* Regenerate Confirmation Modal */}
          {showRegenerateConfirm && (
            <div className="bg-amber-500/10 border border-amber-500/30 rounded-lg p-4 mb-4">
              <p className="text-amber-400 font-medium mb-2">Warning</p>
              <p className="text-sm text-slate-300 mb-3">
                Regenerating your API key will immediately disconnect all existing agents.
                You will need to reinstall the agent on each server with the new key.
              </p>
              <div className="flex gap-2">
                <button
                  onClick={regenerateKey}
                  disabled={regenerating}
                  className="px-3 py-1.5 bg-amber-500/20 border border-amber-500/50 text-amber-400 text-sm font-medium rounded-lg hover:bg-amber-500/30 transition-colors disabled:opacity-50"
                >
                  {regenerating ? 'Regenerating...' : 'Yes, Regenerate Key'}
                </button>
                <button
                  onClick={() => setShowRegenerateConfirm(false)}
                  className="px-3 py-1.5 bg-slate-800 border border-slate-700 text-slate-300 text-sm rounded-lg hover:bg-slate-700 transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {user?.api_key ? (
            <>
              <div className="flex gap-2">
                <div className="flex-1 px-4 py-3 bg-slate-800/50 border border-slate-700 rounded-lg font-mono text-sm text-cyan-400 overflow-x-auto">
                  {user.api_key}
                </div>
                <button
                  onClick={copyApiKey}
                  className="px-4 py-3 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors"
                  title="Copy API key"
                >
                  {copied ? (
                    <Check className="w-5 h-5 text-emerald-400" />
                  ) : (
                    <Copy className="w-5 h-5 text-slate-400" />
                  )}
                </button>
                <button
                  onClick={() => setShowRegenerateConfirm(true)}
                  className="px-3 py-3 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors text-slate-400 hover:text-amber-400"
                  title="Regenerate API key"
                >
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                  </svg>
                </button>
              </div>

              <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4">
                <div className="flex items-center justify-between mb-2">
                  <p className="text-xs text-slate-500">Install command (run on your server):</p>
                  <button
                    onClick={copyInstallCommand}
                    className="flex items-center gap-1 px-2 py-1 text-xs bg-slate-700 hover:bg-slate-600 rounded transition-colors"
                  >
                    {copiedInstall ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-slate-400" />
                        <span className="text-slate-400">Copy</span>
                      </>
                    )}
                  </button>
                </div>
                <code className="text-sm text-cyan-400 font-mono break-all">
                  curl -sSL {APP_ORIGIN}/install.sh | BOXWATCH_KEY={user.api_key} bash
                </code>
                <div className="mt-3 pt-3 border-t border-slate-700">
                  <a
                    href="/install.sh"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-sm text-slate-400 hover:text-cyan-400 transition-colors"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                    View install.sh (review before running)
                  </a>
                </div>
              </div>

              {/* Uninstall command */}
              <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-4 mt-4">
                <p className="text-xs text-slate-500 mb-2">To uninstall (run on your server):</p>
                <code className="text-sm text-slate-400 font-mono">
                  curl -sSL {APP_ORIGIN}/uninstall.sh | bash
                </code>
              </div>
            </>
          ) : (
            <div className="text-slate-500 text-sm">
              No API key generated yet. Add your first server to generate one.
            </div>
          )}
        </div>
      </div>

      {/* Integrations */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700/50 flex items-center gap-2">
          <Webhook className="w-5 h-5 text-cyan-400" />
          <h2 className="text-lg font-semibold text-white">Integrations</h2>
        </div>
        <div className="p-6 space-y-6">
          <p className="text-sm text-slate-400">
            Send alert notifications to Slack or Discord webhooks when server metrics exceed thresholds.
          </p>

          {webhookSuccess && (
            <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-lg p-3 flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span className="text-sm text-emerald-400">{webhookSuccess}</span>
            </div>
          )}

          {/* Slack Webhook */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Slack Webhook URL
            </label>
            <p className="text-xs text-slate-500 mb-2">
              Get your webhook URL from Slack: Workspace Settings &rarr; Apps &rarr; Incoming Webhooks
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={slackWebhook}
                onChange={(e) => setSlackWebhook(e.target.value)}
                placeholder="https://hooks.slack.com/services/..."
                className="flex-1 px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
              <button
                onClick={() => testWebhook('slack')}
                disabled={!slackWebhook || testingSlack}
                className="px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-slate-300"
              >
                {testingSlack ? 'Testing...' : 'Test'}
              </button>
            </div>
          </div>

          {/* Discord Webhook */}
          <div>
            <label className="block text-sm font-medium text-slate-300 mb-2">
              Discord Webhook URL
            </label>
            <p className="text-xs text-slate-500 mb-2">
              Get your webhook URL from Discord: Server Settings &rarr; Integrations &rarr; Webhooks
            </p>
            <div className="flex gap-2">
              <input
                type="url"
                value={discordWebhook}
                onChange={(e) => setDiscordWebhook(e.target.value)}
                placeholder="https://discord.com/api/webhooks/..."
                className="flex-1 px-4 py-2 bg-slate-800/50 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
              <button
                onClick={() => testWebhook('discord')}
                disabled={!discordWebhook || testingDiscord}
                className="px-4 py-2 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium text-slate-300"
              >
                {testingDiscord ? 'Testing...' : 'Test'}
              </button>
            </div>
          </div>

          {/* Save Button */}
          <div className="pt-4 border-t border-slate-700/50">
            <button
              onClick={saveWebhooks}
              disabled={savingWebhooks}
              className="px-6 py-2 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {savingWebhooks ? 'Saving...' : 'Save Webhooks'}
            </button>
          </div>
        </div>
      </div>

      {/* Email Digests */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700/50 flex items-center gap-2">
          <svg className="w-5 h-5 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <h2 className="text-lg font-semibold text-white">Email Digests</h2>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-400">
            Receive periodic email digests summarizing your server health, uptime, and performance trends.
          </p>

          {/* Digest Frequency Dropdown */}
          <div className="p-4 bg-slate-800/50 border border-slate-700 rounded-lg space-y-3">
            <div>
              <label className="block text-sm font-medium text-white mb-2">Digest Frequency</label>
              <select
                value={digestFrequency}
                onChange={(e) => handleDigestFrequencyChange(e.target.value as 'none' | 'weekly' | 'monthly' | 'both')}
                disabled={savingDigestFrequency}
                className="w-full px-4 py-2 bg-slate-700 border border-slate-600 rounded-lg text-white focus:ring-2 focus:ring-cyan-500 focus:outline-none disabled:opacity-50"
              >
                <option value="none">None</option>
                <option value="weekly">Weekly Only</option>
                <option value="monthly">Monthly Only</option>
                <option value="both">Weekly + Monthly</option>
              </select>
              <p className="text-xs text-slate-500 mt-2">
                Weekly digests sent Monday 9 AM. Monthly reports sent 1st of month.
              </p>
            </div>
          </div>

          {/* Test Weekly Digest Button */}
          {(digestFrequency === 'weekly' || digestFrequency === 'both') && (
            <div className="p-4 bg-cyan-500/10 border border-cyan-500/30 rounded-lg">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="font-medium text-cyan-300 mb-1">Preview Weekly Digest</div>
                  <div className="text-sm text-slate-400">
                    Send a test weekly digest to see what your summary will look like.
                  </div>
                </div>
                <button
                  onClick={sendTestWeeklyDigest}
                  disabled={sendingTestWeekly}
                  className="px-4 py-2 bg-cyan-500/20 border border-cyan-500/50 text-cyan-400 font-medium rounded-lg hover:bg-cyan-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {sendingTestWeekly ? 'Sending...' : 'Send Test Weekly Digest'}
                </button>
              </div>
            </div>
          )}

          {/* Test Monthly Report Button */}
          {(digestFrequency === 'monthly' || digestFrequency === 'both') && (
            <div className="p-4 bg-cyan-500/10 border border-cyan-500/30 rounded-lg">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1">
                  <div className="font-medium text-cyan-300 mb-1">Preview Monthly Report</div>
                  <div className="text-sm text-slate-400">
                    Send a test monthly report with your current server stats from the last 30 days.
                  </div>
                </div>
                <button
                  onClick={sendTestReport}
                  disabled={sendingTestReport}
                  className="px-4 py-2 bg-cyan-500/20 border border-cyan-500/50 text-cyan-400 font-medium rounded-lg hover:bg-cyan-500/30 transition-colors disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {sendingTestReport ? 'Sending...' : 'Send Test Report'}
                </button>
              </div>
            </div>
          )}

          {user?.last_report_sent && (
            <div className="text-xs text-slate-500">
              Last report sent: {new Date(user.last_report_sent).toLocaleDateString('en-US', {
                month: 'long',
                day: 'numeric',
                year: 'numeric'
              })}
            </div>
          )}
        </div>
      </div>

      {/* Alert Notification Preferences */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700/50 flex items-center gap-2">
          <AlertTriangle className="w-5 h-5 text-amber-400" />
          <h2 className="text-lg font-semibold text-white">Alert Notifications</h2>
        </div>
        <div className="p-6 space-y-4">
          <p className="text-sm text-slate-400">
            Choose how you want to receive alert notifications when server metrics exceed your thresholds.
          </p>

          {/* Alert Mode Selection */}
          <div className="space-y-3">
            <button
              onClick={() => updateAlertMode('immediate')}
              disabled={savingAlertMode}
              className={`w-full flex items-start gap-4 p-4 rounded-lg border transition-all ${
                alertMode === 'immediate'
                  ? 'bg-cyan-500/10 border-cyan-500/50'
                  : 'bg-slate-800/50 border-slate-700 hover:border-slate-600'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <div className={`w-5 h-5 mt-0.5 rounded-full border-2 flex items-center justify-center ${
                alertMode === 'immediate' ? 'border-cyan-400' : 'border-slate-500'
              }`}>
                {alertMode === 'immediate' && <div className="w-2.5 h-2.5 rounded-full bg-cyan-400" />}
              </div>
              <div className="text-left flex-1">
                <div className={`font-medium mb-1 ${alertMode === 'immediate' ? 'text-cyan-400' : 'text-white'}`}>
                  Immediate Alerts
                </div>
                <div className="text-sm text-slate-400">
                  Get notified immediately via email and webhooks when an alert is triggered. Best for critical monitoring.
                </div>
              </div>
            </button>

            <button
              onClick={() => updateAlertMode('digest')}
              disabled={savingAlertMode}
              className={`w-full flex items-start gap-4 p-4 rounded-lg border transition-all ${
                alertMode === 'digest'
                  ? 'bg-cyan-500/10 border-cyan-500/50'
                  : 'bg-slate-800/50 border-slate-700 hover:border-slate-600'
              } disabled:opacity-50 disabled:cursor-not-allowed`}
            >
              <div className={`w-5 h-5 mt-0.5 rounded-full border-2 flex items-center justify-center ${
                alertMode === 'digest' ? 'border-cyan-400' : 'border-slate-500'
              }`}>
                {alertMode === 'digest' && <div className="w-2.5 h-2.5 rounded-full bg-cyan-400" />}
              </div>
              <div className="text-left flex-1">
                <div className={`font-medium mb-1 ${alertMode === 'digest' ? 'text-cyan-400' : 'text-white'}`}>
                  Daily Digest
                </div>
                <div className="text-sm text-slate-400">
                  Receive a single daily email at 9 AM summarizing all alerts from the past 24 hours. Reduces notification fatigue.
                </div>
              </div>
            </button>
          </div>

          {/* Note */}
          <div className="text-xs text-slate-500">
            Note: Slack/Discord webhook notifications are always sent immediately regardless of this setting.
          </div>
        </div>
      </div>

      {/* Plan */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-700/50">
          <h2 className="text-lg font-semibold text-white">Plan</h2>
        </div>
        <div className="p-6">
          <p className="text-slate-300">You're on the Team plan, free. Every feature is included.</p>
        </div>
      </div>

      {/* Danger zone: delete account */}
      <div className="bg-slate-800/40 backdrop-blur border border-red-500/30 rounded-xl p-6 mt-8">
        <div className="flex items-center gap-2 mb-2">
          <AlertTriangle className="w-5 h-5 text-red-400" />
          <h2 className="text-lg font-semibold text-white">Delete account</h2>
        </div>
        <p className="text-sm text-slate-400 mb-4">
          Permanently delete your account and all associated data: servers, checks, alerts, API keys, dashboards, and devices.
        </p>
        {!showDeleteAccount ? (
          <button
            onClick={() => setShowDeleteAccount(true)}
            className="px-4 py-2 rounded-lg bg-red-500/10 text-red-400 border border-red-500/30 hover:bg-red-500/20 text-sm font-medium"
          >
            Delete account
          </button>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-slate-300">Type <strong>DELETE</strong> to confirm.</p>
            <input
              type="text"
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder="DELETE"
              className="w-full sm:w-64 px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-white text-sm"
            />
            <div className="flex items-center gap-3">
              <button
                onClick={handleDeleteAccount}
                disabled={deleteConfirmText !== 'DELETE' || deletingAccount}
                className="px-4 py-2 rounded-lg bg-red-600 text-white text-sm font-medium disabled:opacity-50"
              >
                {deletingAccount ? 'Deleting...' : 'Permanently delete'}
              </button>
              <button
                onClick={() => { setShowDeleteAccount(false); setDeleteConfirmText('') }}
                className="px-4 py-2 rounded-lg bg-slate-700 text-slate-200 text-sm"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
