'use client'

import { cn } from '@/lib/utils'

interface MetricToggleProps {
  metrics: {
    id: string
    label: string
    enabled: boolean
  }[]
  onChange: (id: string, enabled: boolean) => void
}

export function MetricToggle({ metrics, onChange }: MetricToggleProps) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
      {metrics.map((metric) => (
        <label
          key={metric.id}
          className={cn(
            'flex items-center gap-2 p-3 rounded-md border cursor-pointer transition-colors',
            metric.enabled
              ? 'bg-primary/10 border-primary'
              : 'bg-background border-input hover:bg-accent'
          )}
        >
          <input
            type="checkbox"
            checked={metric.enabled}
            onChange={(e) => onChange(metric.id, e.target.checked)}
            className="w-4 h-4"
          />
          <span className="text-sm font-medium">{metric.label}</span>
        </label>
      ))}
    </div>
  )
}
