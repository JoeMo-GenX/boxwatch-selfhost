'use client'

import { API_BASE } from '@/lib/config'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { 
  Users, Search, ChevronUp, ChevronDown, 
  Server, Bell, Shield, Calendar, Mail,
  ArrowUpCircle, Trash2
} from 'lucide-react'

interface User {
  id: number
  email: string
  plan: string
  is_admin: boolean
  email_verified: boolean
  server_count: number
  alert_count: number
  created_at: string
  last_seen: string | null
}

type SortField = 'id' | 'email' | 'is_admin' | 'server_count' | 'created_at'

export default function UsersPage() {
  const router = useRouter()
  const [users, setUsers] = useState<User[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [sortField, setSortField] = useState<SortField>('created_at')
  const [sortDesc, setSortDesc] = useState(true)

  const API_URL = API_BASE

  useEffect(() => {
    loadUsers()
  }, [])

  const loadUsers = async () => {
    try {
      const token = localStorage.getItem('boxwatch_token')
      const res = await fetch(`${API_URL}/admin/users`, {
        headers: { 'Authorization': `Bearer ${token}` }
      })
      
      if (res.status === 403) {
        router.push('/dashboard')
        return
      }
      
      if (!res.ok) throw new Error('Failed to load users')
      const data = await res.json()
      setUsers(data.users)
      setLoading(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users')
      setLoading(false)
    }
  }

  const toggleAdmin = async (userId: number, email: string, makeAdmin: boolean) => {
    if (!confirm(makeAdmin ? `Make ${email} an admin?` : `Remove admin access from ${email}?`)) return
    try {
      const token = localStorage.getItem('boxwatch_token')
      const res = await fetch(`${API_URL}/admin/users/${userId}/admin`, {
        method: 'PATCH',
        headers: { 'Authorization': `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_admin: makeAdmin })
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update role')
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_admin: makeAdmin } : u))
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to update role')
    }
  }

  const deleteUser = async (userId: number, email: string) => {
    if (!confirm(`Are you sure you want to delete user ${email}? This will delete all their data!`)) return
    if (!confirm(`This is irreversible. Type "DELETE" in the next prompt to confirm.`)) return
    
    const confirmation = prompt('Type DELETE to confirm:')
    if (confirmation !== 'DELETE') {
      alert('Deletion cancelled')
      return
    }

    try {
      const token = localStorage.getItem('boxwatch_token')
      const res = await fetch(`${API_URL}/admin/users/${userId}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      })

      if (!res.ok) {
        const data = await res.json()
        throw new Error(data.error || 'Failed to delete user')
      }

      loadUsers()
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Failed to delete user')
    }
  }

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDesc(!sortDesc)
    } else {
      setSortField(field)
      setSortDesc(true)
    }
  }

  const filteredUsers = users
    .filter(user => {
      if (search && !user.email.toLowerCase().includes(search.toLowerCase())) return false
      return true
    })
    .sort((a, b) => {
      let comparison = 0
      switch (sortField) {
        case 'id':
          comparison = a.id - b.id
          break
        case 'email':
          comparison = a.email.localeCompare(b.email)
          break
        case 'is_admin':
          comparison = Number(a.is_admin) - Number(b.is_admin)
          break
        case 'server_count':
          comparison = a.server_count - b.server_count
          break
        case 'created_at':
          comparison = new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          break
      }
      return sortDesc ? -comparison : comparison
    })

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    })
  }

  if (loading) {
    return (
      <div className="p-8">
        <div className="animate-pulse space-y-4">
          <div className="h-8 bg-slate-700 rounded w-1/4"></div>
          <div className="h-64 bg-slate-700 rounded"></div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="p-8">
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4 text-red-400">
          {error}
        </div>
      </div>
    )
  }

  return (
    <div className="p-8 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-3">
            <Users className="w-7 h-7 text-cyan-400" />
            User Management
          </h1>
          <p className="text-slate-400 mt-1">{users.length} total users</p>
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email..."
            className="w-full pl-10 pr-4 py-2 bg-slate-800 border border-slate-700 rounded-lg text-white placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Users Table */}
      <div className="bg-slate-900/60 border border-slate-700/50 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="border-b border-slate-700/50">
                <th 
                  className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase cursor-pointer hover:text-white"
                  onClick={() => handleSort('id')}
                >
                  <div className="flex items-center gap-1">
                    ID
                    {sortField === 'id' && (sortDesc ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />)}
                  </div>
                </th>
                <th 
                  className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase cursor-pointer hover:text-white"
                  onClick={() => handleSort('email')}
                >
                  <div className="flex items-center gap-1">
                    Email
                    {sortField === 'email' && (sortDesc ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />)}
                  </div>
                </th>
                <th 
                  className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase cursor-pointer hover:text-white"
                  onClick={() => handleSort('is_admin')}
                >
                  <div className="flex items-center gap-1">
                    Role
                  </div>
                </th>
                <th 
                  className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase cursor-pointer hover:text-white"
                  onClick={() => handleSort('server_count')}
                >
                  <div className="flex items-center gap-1">
                    Servers
                    {sortField === 'server_count' && (sortDesc ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />)}
                  </div>
                </th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase">
                  Alerts
                </th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase">
                  Verified
                </th>
                <th 
                  className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase cursor-pointer hover:text-white"
                  onClick={() => handleSort('created_at')}
                >
                  <div className="flex items-center gap-1">
                    Joined
                    {sortField === 'created_at' && (sortDesc ? <ChevronDown className="w-4 h-4" /> : <ChevronUp className="w-4 h-4" />)}
                  </div>
                </th>
                <th className="text-left px-6 py-3 text-xs font-medium text-slate-400 uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-700/50">
              {filteredUsers.map((user) => (
                <tr key={user.id} className="hover:bg-slate-800/30">
                  <td className="px-6 py-4 text-slate-500 text-sm">
                    #{user.id}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <Mail className="w-4 h-4 text-slate-500" />
                      <span className="text-white">{user.email}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <span className={user.is_admin ? 'text-cyan-400 text-sm font-medium' : 'text-slate-400 text-sm'}>
                      {user.is_admin ? 'Admin' : 'User'}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2 text-slate-400">
                      <Server className="w-4 h-4" />
                      <span>{user.server_count}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2 text-slate-400">
                      <Bell className="w-4 h-4" />
                      <span>{user.alert_count}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    {user.email_verified ? (
                      <span className="text-emerald-400">✓</span>
                    ) : (
                      <span className="text-amber-400">✗</span>
                    )}
                  </td>
                  <td className="px-6 py-4 text-slate-400 text-sm">
                    {formatDate(user.created_at)}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleAdmin(user.id, user.email, !user.is_admin)}
                        className="px-2 py-1 bg-slate-800 border border-slate-700 rounded text-sm text-white hover:border-cyan-500"
                      >
                        {user.is_admin ? 'Remove admin' : 'Make admin'}
                      </button>
                      
                      {/* Delete button */}
                      {!user.is_admin && (
                        <button
                          onClick={() => deleteUser(user.id, user.email)}
                          className="p-1 text-slate-500 hover:text-red-400 transition-colors"
                          title="Delete user"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filteredUsers.length === 0 && (
          <div className="text-center py-12 text-slate-400">
            No users found
          </div>
        )}
      </div>

    </div>
  )
}
