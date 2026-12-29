'use client'

import { API_BASE } from '@/lib/config'

import { useState, useEffect } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import { Shield, ShieldCheck, ShieldOff, Key, Copy, AlertTriangle, RefreshCw } from 'lucide-react'

interface TwoFactorSettingsProps {
  enabled: boolean
  onStatusChange?: (enabled: boolean) => void
}

export default function TwoFactorSettings({ enabled: initialEnabled, onStatusChange }: TwoFactorSettingsProps) {
  const [enabled, setEnabled] = useState(initialEnabled)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
  
  // Setup flow
  const [showSetup, setShowSetup] = useState(false)
  const [setupSecret, setSetupSecret] = useState('')
  const [setupQrUrl, setSetupQrUrl] = useState('')
  const [setupRecoveryCodes, setSetupRecoveryCodes] = useState<string[]>([])
  const [setupCode, setSetupCode] = useState('')
  const [verifying, setVerifying] = useState(false)
  const [showRecoveryCodes, setShowRecoveryCodes] = useState(false)
  
  // Disable flow
  const [showDisable, setShowDisable] = useState(false)
  const [disableCode, setDisableCode] = useState('')
  const [disabling, setDisabling] = useState(false)
  
  // Regenerate codes
  const [showRegen, setShowRegen] = useState(false)
  const [regenCode, setRegenCode] = useState('')
  const [regenerating, setRegenerating] = useState(false)
  const [newCodes, setNewCodes] = useState<string[]>([])

  const API_URL = API_BASE

  useEffect(() => {
    setEnabled(initialEnabled)
  }, [initialEnabled])

  const getToken = () => localStorage.getItem('boxwatch_token')

  const startSetup = async () => {
    setLoading(true)
    setError('')
    try {
      const response = await fetch(`${API_URL}/auth/2fa/setup`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${getToken()}`,
          'Content-Type': 'application/json'
        }
      })
      
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to setup 2FA')
      
      setSetupSecret(data.secret)
      setSetupQrUrl(data.otpauth)
      setSetupRecoveryCodes(data.recovery_codes)
      setShowSetup(true)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const verifyAndEnable = async () => {
    if (!setupCode || setupCode.length < 6) {
      setError('Please enter a 6-digit code')
      return
    }
    
    setVerifying(true)
    setError('')
    try {
      const response = await fetch(`${API_URL}/auth/2fa/enable`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${getToken()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          code: setupCode,
          recovery_codes: setupRecoveryCodes
        })
      })
      
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to enable 2FA')
      
      setEnabled(true)
      setShowSetup(false)
      setShowRecoveryCodes(true)
      onStatusChange?.(true)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setVerifying(false)
    }
  }

  const disable2FA = async () => {
    if (!disableCode || disableCode.length < 6) {
      setError('Please enter a 6-digit code')
      return
    }
    
    setDisabling(true)
    setError('')
    try {
      const response = await fetch(`${API_URL}/auth/2fa`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${getToken()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ code: disableCode })
      })
      
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to disable 2FA')
      
      setEnabled(false)
      setShowDisable(false)
      setDisableCode('')
      setSuccess('Two-factor authentication disabled')
      onStatusChange?.(false)
    } catch (err: any) {
      setError(err.message)
    } finally {
      setDisabling(false)
    }
  }

  const regenerateCodes = async () => {
    if (!regenCode || regenCode.length < 6) {
      setError('Please enter a 6-digit code')
      return
    }
    
    setRegenerating(true)
    setError('')
    try {
      const response = await fetch(`${API_URL}/auth/2fa/regenerate-codes`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${getToken()}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ code: regenCode })
      })
      
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to regenerate codes')
      
      setNewCodes(data.recovery_codes)
      setShowRegen(false)
      setRegenCode('')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setRegenerating(false)
    }
  }

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    setSuccess('Copied!')
    setTimeout(() => setSuccess(''), 2000)
  }

  return (
    <div className="bg-slate-800/50 border border-slate-700 rounded-lg p-6">
      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-3">
          {enabled ? (
            <ShieldCheck className="w-5 h-5 text-emerald-400" />
          ) : (
            <Shield className="w-5 h-5 text-slate-400" />
          )}
          <div>
            <h3 className="font-medium">Two-Factor Authentication</h3>
            <p className="text-sm text-slate-400">
              {enabled ? 'Enabled - Extra security active' : 'Add an extra layer of security'}
            </p>
          </div>
        </div>
        <span className={`px-2 py-1 rounded text-xs font-medium ${enabled ? 'bg-emerald-500/20 text-emerald-400' : 'bg-slate-700 text-slate-400'}`}>
          {enabled ? 'Active' : 'Inactive'}
        </span>
      </div>
      
      {error && (
        <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded text-red-400 text-sm flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          {error}
        </div>
      )}
      
      {success && (
        <div className="mb-4 p-3 bg-emerald-500/20 border border-emerald-500/50 rounded text-emerald-400 text-sm">
          {success}
        </div>
      )}
      
      {!enabled && !showSetup && (
        <button
          onClick={startSetup}
          disabled={loading}
          className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-slate-900 font-medium rounded transition disabled:opacity-50"
        >
          {loading ? 'Loading...' : 'Enable 2FA'}
        </button>
      )}
      
      {enabled && !showDisable && !showRegen && !showRecoveryCodes && (
        <div className="flex gap-3">
          <button
            onClick={() => setShowRegen(true)}
            className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded transition flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Regenerate Codes
          </button>
          <button
            onClick={() => setShowDisable(true)}
            className="px-4 py-2 bg-red-500/20 hover:bg-red-500/30 text-red-400 rounded transition flex items-center gap-2"
          >
            <ShieldOff className="w-4 h-4" />
            Disable 2FA
          </button>
        </div>
      )}
      
      {/* Setup Flow */}
      {showSetup && (
        <div className="space-y-4 mt-4">
          <div className="p-4 bg-slate-900/50 rounded-lg">
            <h4 className="font-medium mb-3">Step 1: Scan QR Code</h4>
            <div className="flex items-start gap-6">
              <div className="bg-white p-3 rounded">
                {setupQrUrl ? (
                  <QRCodeSVG value={setupQrUrl} size={160} level="M" />
                ) : (
                  <div className="w-40 h-40 flex items-center justify-center text-slate-400">
                    Loading...
                  </div>
                )}
              </div>
              <div className="flex-1">
                <p className="text-sm text-slate-400 mb-2">
                  Or enter this code manually:
                </p>
                <div className="flex items-center gap-2 mb-4">
                  <code className="bg-slate-800 px-3 py-1 rounded text-sm font-mono">{setupSecret}</code>
                  <button 
                    onClick={() => copyToClipboard(setupSecret)}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-sm text-slate-400">
                  Use Google Authenticator, Authy, 1Password, or any TOTP app.
                </p>
              </div>
            </div>
          </div>
          
          <div className="p-4 bg-slate-900/50 rounded-lg">
            <h4 className="font-medium mb-3">Step 2: Save Recovery Codes</h4>
            <p className="text-sm text-slate-400 mb-3">
              Store these codes securely. You can use them to access your account if you lose your authenticator.
            </p>
            <div className="grid grid-cols-2 gap-2 bg-slate-800 p-3 rounded font-mono text-sm">
              {setupRecoveryCodes.map((code, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-slate-500">{i + 1}.</span>
                  <span>{code}</span>
                </div>
              ))}
            </div>
            <button
              onClick={() => copyToClipboard(setupRecoveryCodes.join('\n'))}
              className="mt-3 text-sm text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
            >
              <Copy className="w-4 h-4" />
              Copy all codes
            </button>
          </div>
          
          <div className="p-4 bg-slate-900/50 rounded-lg">
            <h4 className="font-medium mb-3">Step 3: Verify Setup</h4>
            <p className="text-sm text-slate-400 mb-3">
              Enter the 6-digit code from your authenticator app to confirm setup.
            </p>
            <div className="flex gap-3">
              <input
                type="text"
                value={setupCode}
                onChange={(e) => setSetupCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-32 px-3 py-2 bg-slate-800 border border-slate-600 rounded text-center text-lg tracking-widest"
                maxLength={6}
              />
              <button
                onClick={verifyAndEnable}
                disabled={verifying || setupCode.length !== 6}
                className="px-4 py-2 bg-emerald-500 hover:bg-emerald-600 text-white font-medium rounded transition disabled:opacity-50"
              >
                {verifying ? 'Verifying...' : 'Verify & Enable'}
              </button>
              <button
                onClick={() => { setShowSetup(false); setSetupCode(''); setError(''); }}
                className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded transition"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Disable Flow */}
      {showDisable && (
        <div className="p-4 bg-slate-900/50 rounded-lg mt-4">
          <h4 className="font-medium mb-3 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400" />
            Disable Two-Factor Authentication
          </h4>
          <p className="text-sm text-slate-400 mb-3">
            Enter a code from your authenticator to confirm.
          </p>
          <div className="flex gap-3">
            <input
              type="text"
              value={disableCode}
              onChange={(e) => setDisableCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-32 px-3 py-2 bg-slate-800 border border-slate-600 rounded text-center text-lg tracking-widest"
              maxLength={6}
            />
            <button
              onClick={disable2FA}
              disabled={disabling || disableCode.length !== 6}
              className="px-4 py-2 bg-red-500 hover:bg-red-600 text-white font-medium rounded transition disabled:opacity-50"
            >
              {disabling ? 'Disabling...' : 'Disable 2FA'}
            </button>
            <button
              onClick={() => { setShowDisable(false); setDisableCode(''); setError(''); }}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      
      {/* Regenerate Codes Flow */}
      {showRegen && (
        <div className="p-4 bg-slate-900/50 rounded-lg mt-4">
          <h4 className="font-medium mb-3">Regenerate Recovery Codes</h4>
          <p className="text-sm text-slate-400 mb-3">
            Enter a code from your authenticator to generate new recovery codes. Old codes will no longer work.
          </p>
          <div className="flex gap-3">
            <input
              type="text"
              value={regenCode}
              onChange={(e) => setRegenCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className="w-32 px-3 py-2 bg-slate-800 border border-slate-600 rounded text-center text-lg tracking-widest"
              maxLength={6}
            />
            <button
              onClick={regenerateCodes}
              disabled={regenerating || regenCode.length !== 6}
              className="px-4 py-2 bg-cyan-500 hover:bg-cyan-600 text-slate-900 font-medium rounded transition disabled:opacity-50"
            >
              {regenerating ? 'Processing...' : 'Generate New Codes'}
            </button>
            <button
              onClick={() => { setShowRegen(false); setRegenCode(''); setError(''); }}
              className="px-4 py-2 bg-slate-700 hover:bg-slate-600 text-slate-200 rounded transition"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
      
      {/* New Recovery Codes Display */}
      {newCodes.length > 0 && (
        <div className="p-4 bg-slate-900/50 rounded-lg mt-4">
          <h4 className="font-medium mb-3 flex items-center gap-2">
            <Key className="w-4 h-4 text-emerald-400" />
            New Recovery Codes
          </h4>
          <p className="text-sm text-slate-400 mb-3">
            Save these new codes. Your old codes are now invalid.
          </p>
          <div className="grid grid-cols-2 gap-2 bg-slate-800 p-3 rounded font-mono text-sm mb-3">
            {newCodes.map((code, i) => (
              <div key={i} className="flex items-center gap-2">
                <span className="text-slate-500">{i + 1}.</span>
                <span>{code}</span>
              </div>
            ))}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => copyToClipboard(newCodes.join('\n'))}
              className="text-sm text-cyan-400 hover:text-cyan-300 flex items-center gap-1"
            >
              <Copy className="w-4 h-4" />
              Copy all codes
            </button>
            <button
              onClick={() => setNewCodes([])}
              className="text-sm text-slate-400 hover:text-slate-300"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
