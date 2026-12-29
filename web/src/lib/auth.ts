import { API_BASE } from '@/lib/config'
const API_URL = API_BASE

export function isAuthenticated(): boolean {
  if (typeof window === 'undefined') return false
  // Check localStorage for backward compatibility
  return !!localStorage.getItem('boxwatch_token')
}

export function getToken(): string | null {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('boxwatch_token')
}

export function requireAuth(): boolean {
  if (!isAuthenticated()) {
    if (typeof window !== 'undefined') {
      window.location.href = '/login'
    }
    return false
  }
  return true
}

export async function logout(): Promise<void> {
  if (typeof window !== 'undefined') {
    // Clear localStorage
    localStorage.removeItem('boxwatch_token')
    
    // Call logout endpoint to clear HttpOnly cookie
    try {
      await fetch(`${API_URL}/auth/logout`, {
        method: 'POST',
        credentials: 'include'
      })
    } catch (e) {
      // Ignore errors, still redirect
    }
    
    window.location.href = '/login'
  }
}

/**
 * Fetch with auth - uses both localStorage token and credentials (for HttpOnly cookies)
 */
export async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  const token = getToken()
  
  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...options.headers,
  }
  
  // Add Bearer token if available (backward compatibility)
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`
  }
  
  const response = await fetch(url, {
    ...options,
    headers,
    credentials: 'include', // Include HttpOnly cookies
  })
  
  // Auto-redirect to login on 401
  if (response.status === 401) {
    logout()
    throw new Error('Session expired')
  }
  
  return response
}

/**
 * Helper for GET requests with auth
 */
export async function authGet(url: string): Promise<any> {
  const response = await fetchWithAuth(url)
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }))
    throw new Error(error.error || 'Request failed')
  }
  return response.json()
}

/**
 * Helper for POST requests with auth
 */
export async function authPost(url: string, data?: any): Promise<any> {
  const response = await fetchWithAuth(url, {
    method: 'POST',
    body: data ? JSON.stringify(data) : undefined,
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }))
    throw new Error(error.error || 'Request failed')
  }
  return response.json()
}

/**
 * Helper for PATCH requests with auth
 */
export async function authPatch(url: string, data: any): Promise<any> {
  const response = await fetchWithAuth(url, {
    method: 'PATCH',
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }))
    throw new Error(error.error || 'Request failed')
  }
  return response.json()
}

/**
 * Helper for DELETE requests with auth
 */
export async function authDelete(url: string): Promise<any> {
  const response = await fetchWithAuth(url, {
    method: 'DELETE',
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Request failed' }))
    throw new Error(error.error || 'Request failed')
  }
  return response.json()
}

/**
 * Helper for PUT requests with auth
 */
export async function authPut(url: string, data: any): Promise<any> {
  const response = await fetchWithAuth(url, {
    method: "PUT",
    body: JSON.stringify(data),
  })
  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "Request failed" }))
    throw new Error(error.error || "Request failed")
  }
  return response.json()
}
