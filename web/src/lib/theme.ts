// Theme utility functions for consistent styling across pages

export function getThemeClasses(isDark: boolean) {
  return {
    // Backgrounds
    pageBg: isDark ? 'bg-slate-950' : 'bg-slate-100',
    cardBg: isDark ? 'bg-slate-900/60 border-slate-700/50' : 'bg-white border-slate-200 shadow-sm',
    inputBg: isDark ? 'bg-slate-800/50 border-slate-700' : 'bg-white border-slate-300',
    hoverBg: isDark ? 'hover:bg-slate-800/50' : 'hover:bg-slate-50',
    
    // Text
    textPrimary: isDark ? 'text-white' : 'text-slate-900',
    textSecondary: isDark ? 'text-slate-400' : 'text-slate-600',
    textMuted: isDark ? 'text-slate-500' : 'text-slate-500',
    textAccent: 'text-cyan-500',
    
    // Borders
    border: isDark ? 'border-slate-700/50' : 'border-slate-200',
    borderHover: isDark ? 'hover:border-cyan-500/50' : 'hover:border-cyan-400',
    
    // Progress bars
    progressBg: isDark ? 'bg-slate-800' : 'bg-slate-200',
    
    // Cards
    card: isDark 
      ? 'bg-slate-900/60 border border-slate-700/50 rounded-xl' 
      : 'bg-white border border-slate-200 shadow-sm rounded-xl',
    cardHover: isDark
      ? 'bg-slate-900/60 border border-slate-700/50 rounded-xl hover:border-cyan-500/50'
      : 'bg-white border border-slate-200 shadow-sm rounded-xl hover:border-cyan-400 hover:shadow-md',
    
    // Inputs
    input: isDark
      ? 'bg-slate-800/50 border border-slate-700 text-white placeholder-slate-500 focus:border-cyan-500'
      : 'bg-white border border-slate-300 text-slate-900 placeholder-slate-400 focus:border-cyan-500',
    select: isDark
      ? 'bg-slate-800/50 border border-slate-700 text-white'
      : 'bg-white border border-slate-300 text-slate-900',
    
    // Buttons
    buttonPrimary: 'bg-gradient-to-r from-cyan-500 to-emerald-500 text-white font-semibold hover:from-cyan-400 hover:to-emerald-400 shadow-lg shadow-cyan-500/20',
    buttonSecondary: isDark
      ? 'bg-slate-800 border border-slate-700 text-white hover:bg-slate-700'
      : 'bg-white border border-slate-300 text-slate-900 hover:bg-slate-50',
    buttonGhost: isDark
      ? 'text-slate-400 hover:text-white hover:bg-slate-800/50'
      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100',
    
    // Status badges
    statusOnline: 'bg-emerald-500/20 text-emerald-600',
    statusWarning: 'bg-amber-500/20 text-amber-600',
    statusCritical: 'bg-red-500/20 text-red-600',
    statusOffline: isDark ? 'bg-slate-500/20 text-slate-400' : 'bg-slate-100 text-slate-500',
    
    // Table
    tableHeader: isDark ? 'border-slate-700/50 bg-slate-900/30' : 'border-slate-200 bg-slate-50',
    tableRow: isDark ? 'border-slate-700/50 hover:bg-slate-800/30' : 'border-slate-200 hover:bg-slate-50',
    
    // Modal/Overlay
    overlay: isDark ? 'bg-black/70' : 'bg-black/50',
    modal: isDark ? 'bg-slate-900 border-slate-700' : 'bg-white border-slate-200',
  }
}

export function getStatusColor(status: string, isDark: boolean) {
  switch (status) {
    case 'ok':
    case 'online':
      return 'bg-emerald-500/20 text-emerald-600'
    case 'warning':
      return 'bg-amber-500/20 text-amber-600'
    case 'critical':
      return 'bg-red-500/20 text-red-600'
    default:
      return isDark ? 'bg-slate-500/20 text-slate-400' : 'bg-slate-100 text-slate-500'
  }
}

export function getMetricColor(value: number) {
  if (value < 60) return 'bg-emerald-500'
  if (value < 80) return 'bg-amber-500'
  return 'bg-red-500'
}
