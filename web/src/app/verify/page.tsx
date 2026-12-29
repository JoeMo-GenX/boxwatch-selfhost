'use client'

import { API_BASE } from '@/lib/config'

import { Suspense, useEffect, useState } from 'react'
import { useSearchParams, useRouter } from 'next/navigation'
import Link from 'next/link'

function VerifyContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const token = searchParams.get('token')
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [message, setMessage] = useState('')

  useEffect(() => {
    if (!token) {
      setStatus('error')
      setMessage('No verification token provided')
      return
    }

    const verifyEmail = async () => {
      try {
        const apiUrl = API_BASE
        const response = await fetch(`${apiUrl}/auth/verify?token=${token}`)
        const data = await response.json()

        if (response.ok) {
          setStatus('success')
          setMessage(data.message || 'Email verified successfully!')
          // Auto-redirect to dashboard after 2 seconds
          setTimeout(() => {
            router.push('/login')
          }, 2000)
        } else {
          setStatus('error')
          setMessage(data.error || 'Verification failed')
        }
      } catch (error) {
        setStatus('error')
        setMessage('Failed to verify email. Please try again.')
      }
    }

    verifyEmail()
  }, [token, router])

  return (
    <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-8 backdrop-blur">
      {status === 'loading' && (
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
          <h1 className="text-xl font-semibold text-white mb-2">Verifying your email...</h1>
          <p className="text-slate-400">Please wait a moment</p>
        </div>
      )}

      {status === 'success' && (
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 bg-emerald-500/20 rounded-full flex items-center justify-center">
            <svg className="w-8 h-8 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-white mb-2">Email Verified!</h1>
          <p className="text-slate-400 mb-6">{message}</p>
          <p className="text-slate-500 text-sm mb-4">Redirecting to login...</p>
          <Link 
            href="/login" 
            className="inline-block px-6 py-3 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all"
          >
            Go to Login Now
          </Link>
        </div>
      )}

      {status === 'error' && (
        <div className="text-center">
          <div className="w-16 h-16 mx-auto mb-4 bg-red-500/20 rounded-full flex items-center justify-center">
            <svg className="w-8 h-8 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </div>
          <h1 className="text-xl font-semibold text-white mb-2">Verification Failed</h1>
          <p className="text-slate-400 mb-6">{message}</p>
          <div className="space-y-3">
            <Link 
              href="/login" 
              className="block px-6 py-3 bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold rounded-lg hover:from-cyan-400 hover:to-emerald-400 transition-all"
            >
              Try Logging In
            </Link>
            <p className="text-slate-500 text-sm">
              If your account is already verified, you can log in directly.
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

function LoadingFallback() {
  return (
    <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl p-8 backdrop-blur text-center">
      <div className="w-16 h-16 mx-auto mb-4 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
      <h1 className="text-xl font-semibold text-white mb-2">Loading...</h1>
    </div>
  )
}

export default function VerifyPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950 p-4">
      {/* Background elements */}
      <div className="fixed inset-0 bg-grid opacity-20"></div>
      <div className="fixed top-1/4 left-1/3 w-96 h-96 rounded-full blur-[128px] bg-cyan-500/10"></div>
      
      <div className="relative z-10 max-w-md w-full">
        {/* Header */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-400 to-emerald-500 flex items-center justify-center shadow-lg shadow-cyan-500/25">
              <svg className="w-6 h-6 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M5 12l4-4m-4 4l4 4m10-4l-4-4m4 4l-4 4" />
              </svg>
            </div>
            <span className="font-mono text-2xl font-bold text-white">
              <span className="text-cyan-400">Box</span>Watch
            </span>
          </Link>
        </div>

        <Suspense fallback={<LoadingFallback />}>
          <VerifyContent />
        </Suspense>
      </div>
    </div>
  )
}
