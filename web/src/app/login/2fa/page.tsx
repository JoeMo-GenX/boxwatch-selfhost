'use client'

import { API_BASE } from '@/lib/config'

import { useState, Suspense } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Shield, Key, AlertTriangle, ArrowLeft } from 'lucide-react'

function TwoFactorContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const email = searchParams.get('email') || ''
  
  const [code, setCode] = useState('')
  const [recoveryCode, setRecoveryCode] = useState('')
  const [useRecovery, setUseRecovery] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const API_URL = API_BASE

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!useRecovery && code.length !== 6) {
      setError('Please enter a 6-digit code')
      return
    }
    
    if (useRecovery && recoveryCode.length < 10) {
      setError('Please enter a valid recovery code')
      return
    }
    
    setLoading(true)
    setError('')
    
    try {
      // Get password from session storage (set during initial login)
      const password = sessionStorage.getItem('bw_login_password')
      
      const response = await fetch(`${API_URL}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          two_factor_code: useRecovery ? undefined : code,
          recovery_code: useRecovery ? recoveryCode : undefined
        })
      })
      
      const data = await response.json()
      
      if (!response.ok) {
        throw new Error(data.error || 'Verification failed')
      }
      
      // Clear password from session storage
      sessionStorage.removeItem('bw_login_password')
      
      // Store token
      localStorage.setItem('boxwatch_token', data.token)
      
      // Redirect to dashboard
      router.push('/dashboard')
    } catch (err: any) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  const handleBack = () => {
    sessionStorage.removeItem('bw_login_password')
    router.push('/login')
  }

  return (
    <div className="w-full max-w-md">
      <div className="bg-slate-800 border border-slate-700 rounded-lg p-8">
        <div className="text-center mb-6">
          <div className="w-16 h-16 bg-cyan-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
            <Shield className="w-8 h-8 text-cyan-400" />
          </div>
          <h1 className="text-2xl font-bold text-white mb-2">Two-Factor Authentication</h1>
          <p className="text-slate-400">
            {useRecovery 
              ? 'Enter one of your recovery codes'
              : 'Enter the code from your authenticator app'
            }
          </p>
        </div>
        
        {error && (
          <div className="mb-4 p-3 bg-red-500/20 border border-red-500/50 rounded text-red-400 text-sm flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            {error}
          </div>
        )}
        
        <form onSubmit={handleSubmit} className="space-y-4">
          {!useRecovery ? (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Authentication Code
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                className="w-full px-4 py-3 bg-slate-900 border border-slate-600 rounded text-center text-2xl tracking-widest text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                maxLength={6}
                autoFocus
              />
            </div>
          ) : (
            <div>
              <label className="block text-sm font-medium text-slate-300 mb-2">
                Recovery Code
              </label>
              <input
                type="text"
                value={recoveryCode}
                onChange={(e) => setRecoveryCode(e.target.value.toUpperCase())}
                placeholder="Enter recovery code"
                className="w-full px-4 py-3 bg-slate-900 border border-slate-600 rounded text-center text-lg tracking-wider text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
                autoFocus
              />
            </div>
          )}
          
          <button
            type="submit"
            disabled={loading || (!useRecovery && code.length !== 6) || (useRecovery && recoveryCode.length < 10)}
            className="w-full py-3 bg-cyan-500 hover:bg-cyan-600 text-slate-900 font-medium rounded transition disabled:opacity-50"
          >
            {loading ? 'Verifying...' : 'Verify'}
          </button>
        </form>
        
        <div className="mt-6 pt-6 border-t border-slate-700">
          <button
            onClick={() => setUseRecovery(!useRecovery)}
            className="w-full text-sm text-slate-400 hover:text-slate-200 flex items-center justify-center gap-2"
          >
            <Key className="w-4 h-4" />
            {useRecovery ? 'Use authenticator code instead' : 'Use recovery code instead'}
          </button>
        </div>
        
        <div className="mt-4">
          <button
            onClick={handleBack}
            className="w-full text-sm text-slate-400 hover:text-slate-200 flex items-center justify-center gap-2"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to login
          </button>
        </div>
      </div>
    </div>
  )
}

export default function TwoFactorPage() {
  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <Suspense fallback={
        <div className="w-full max-w-md text-center text-slate-400">
          Loading...
        </div>
      }>
        <TwoFactorContent />
      </Suspense>
    </div>
  )
}
