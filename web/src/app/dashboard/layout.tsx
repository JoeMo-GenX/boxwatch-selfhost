'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'
import { Monitor, Server, Zap, Tv, Settings, LogOut, Bell, FileText, BarChart3, Users, Sun, Moon, Menu, X, GitCompare, Clock, Globe } from 'lucide-react';
import { cn } from '@/lib/utils'
import { useTheme } from '@/components/ThemeProvider'

const navItems = [
  { href: '/dashboard', label: 'Overview', icon: Monitor },
  { href: '/dashboard/servers', label: 'Servers', icon: Server },
  { href: '/dashboard/alerts', label: 'Alerts', icon: Bell },
  { href: '/dashboard/uptime', label: 'Uptime', icon: Globe },
  { href: '/dashboard/checks', label: 'Checks', icon: Clock },
  { href: '/dashboard/endpoints', label: 'Endpoints', icon: Zap },
  { href: '/dashboard/compare', label: 'Compare', icon: GitCompare },
  { href: '/dashboard/displays', label: 'TV Dashboards', icon: Tv },
  { href: '/dashboard/status', label: 'Status Pages', icon: FileText },
  { href: '/dashboard/settings', label: 'Settings', icon: Settings },
]

const adminNavItems = [
  { href: '/dashboard/stats', label: 'Site Stats', icon: BarChart3 },
  { href: '/dashboard/users', label: 'Users', icon: Users },
]

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const router = useRouter()
  const pathname = usePathname()
  const { theme, toggleTheme } = useTheme()
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const API_URL = API_BASE

  useEffect(() => {
    // Check auth on client only
    const token = localStorage.getItem('boxwatch_token')
    if (!token) {
      router.push('/login')
    } else {
      setIsAuthenticated(true)
      // Check if admin
      fetch(`${API_URL}/auth/me`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
        .then(res => res.json())
        .then(data => {
          if (data.user?.is_admin) {
            setIsAdmin(true)
          }
        })
        .catch(() => {})
    }
  }, [router, API_URL])

  // Close mobile menu on route change
  useEffect(() => {
    setMobileMenuOpen(false)
  }, [pathname])

  // Show loading while checking auth
  if (isAuthenticated === null) {
    return (
      <div className={cn(
        "min-h-screen flex items-center justify-center",
        theme === 'dark' ? 'bg-slate-950' : 'bg-slate-50'
      )}>
        <div className="text-center">
          <div className="w-12 h-12 mx-auto mb-4 border-4 border-cyan-500/30 border-t-cyan-500 rounded-full animate-spin"></div>
          <p className={theme === 'dark' ? 'text-slate-400' : 'text-slate-500'}>Loading...</p>
        </div>
      </div>
    )
  }

  const isDark = theme === 'dark'

  return (
    <div className={cn(
      "min-h-screen transition-colors duration-200",
      isDark ? 'bg-slate-950' : 'bg-slate-100'
    )}>
      {/* Top Nav */}
      <header className={cn(
        "border-b backdrop-blur sticky top-0 z-40",
        isDark 
          ? 'border-slate-800 bg-slate-900/80' 
          : 'border-slate-200 bg-white/80'
      )}>
        <div className="flex items-center justify-between px-4 md:px-6 py-3 md:py-4">
          <div className="flex items-center gap-4">
            {/* Mobile menu button */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className={cn(
                "md:hidden p-2 rounded-lg transition-colors",
                isDark 
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800' 
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
              )}
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            
            <Link href="/dashboard" className="flex items-center gap-2 md:gap-3">
              <div className="w-8 h-8 rounded bg-gradient-to-br from-cyan-400 to-emerald-500 flex items-center justify-center shadow-lg shadow-cyan-500/20">
                <svg className="w-5 h-5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 12h14M5 12l4-4m-4 4l4 4m10-4l-4-4m4 4l-4 4" />
                </svg>
              </div>
              <span className="font-mono text-lg font-bold">
                <span className="text-cyan-500">Box</span>
                <span className={isDark ? 'text-white' : 'text-slate-800'}>Watch</span>
              </span>
            </Link>
          </div>
          
          <div className="flex items-center gap-2 md:gap-4">
            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className={cn(
                "p-2 rounded-lg transition-colors",
                isDark 
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800' 
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-200'
              )}
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
            
            
            <Link 
              href="/logout"
              className={cn(
                "flex items-center gap-2 text-sm transition-colors",
                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
              )}
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Logout</span>
            </Link>
          </div>
        </div>
      </header>

      <div className="flex">
        {/* Mobile Sidebar Overlay */}
        {mobileMenuOpen && (
          <div 
            className="fixed inset-0 bg-black/50 z-30 md:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}
        
        {/* Sidebar */}
        <aside className={cn(
          "fixed md:sticky top-[57px] md:top-0 left-0 z-30 w-64 shrink-0 border-r min-h-[calc(100vh-57px)] md:min-h-screen p-4 transition-transform duration-200 md:translate-x-0",
          isDark 
            ? 'border-slate-800 bg-slate-900/50' 
            : 'border-slate-200 bg-white',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        )}>
          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon
              const isActive = pathname === item.href || 
                (item.href !== '/dashboard' && pathname?.startsWith(item.href))
              
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMobileMenuOpen(false)}
                  className={cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all',
                    isActive
                      ? isDark
                        ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 text-white border border-cyan-500/30'
                        : 'bg-gradient-to-r from-cyan-50 to-emerald-50 text-cyan-700 border border-cyan-200'
                      : isDark
                        ? 'text-slate-400 hover:bg-slate-800/50 hover:text-white'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  )}
                >
                  <Icon className={cn(
                    "w-4 h-4",
                    isActive && !isDark && 'text-cyan-600'
                  )} />
                  {item.label}
                </Link>
              )
            })}
            
            {/* Admin Section */}
            {isAdmin && (
              <>
                <div className={cn(
                  "pt-4 mt-4 border-t",
                  isDark ? 'border-slate-800' : 'border-slate-200'
                )}>
                  <p className={cn(
                    "px-3 text-xs font-semibold uppercase tracking-wider mb-2",
                    isDark ? 'text-slate-500' : 'text-slate-400'
                  )}>Admin</p>
                  {adminNavItems.map((item) => {
                    const Icon = item.icon
                    const isActive = pathname === item.href
                    
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileMenuOpen(false)}
                        className={cn(
                          'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all',
                          isActive
                            ? isDark
                              ? 'bg-gradient-to-r from-orange-500/20 to-amber-500/20 text-white border border-orange-500/30'
                              : 'bg-gradient-to-r from-orange-50 to-amber-50 text-orange-700 border border-orange-200'
                            : isDark
                              ? 'text-slate-400 hover:bg-slate-800/50 hover:text-white'
                              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                        )}
                      >
                        <Icon className="w-4 h-4" />
                        {item.label}
                      </Link>
                    )
                  })}
                </div>
              </>
            )}
          </nav>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 md:p-8 min-h-[calc(100vh-57px)]">
          {children}
        </main>
      </div>
    </div>
  )
}
