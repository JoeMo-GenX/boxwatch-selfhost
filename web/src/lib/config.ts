// Everything is served from one address: the web app at /, the API at /api.
export const APP_ORIGIN = typeof window !== 'undefined' ? window.location.origin : ''
export const API_BASE = process.env.NEXT_PUBLIC_API_URL || `${APP_ORIGIN}/api`
