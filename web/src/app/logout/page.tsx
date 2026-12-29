'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

export default function LogoutPage() {
  const router = useRouter()

  useEffect(() => {
    localStorage.removeItem('boxwatch_token')
    localStorage.removeItem('boxwatch_user')
    router.push('/login')
  }, [router])

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-950">
      <p className="text-white">Logging out...</p>
    </div>
  )
}
