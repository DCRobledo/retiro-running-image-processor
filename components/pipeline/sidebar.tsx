'use client'

import { cn } from '@/lib/utils'
import { usePipelineStore } from '@/lib/store'
import type { TabType } from '@/lib/types'
import { CheckCircle2, Filter, ImageIcon } from 'lucide-react'

const tabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
  { id: 'selected', label: 'Uploaded', icon: <CheckCircle2 className="h-4 w-4" /> },
  { id: 'filtered', label: 'Filtered', icon: <Filter className="h-4 w-4" /> },
  { id: 'edited', label: 'Edited', icon: <ImageIcon className="h-4 w-4" /> },
]

export function Sidebar() {
  const { currentTab, setCurrentTab, uploadedImages, filteredImages, editedImages } = usePipelineStore()

  const getCounts = (tab: TabType): number => {
    switch (tab) {
      case 'selected':
        return uploadedImages.length
      case 'filtered':
        return filteredImages.length
      case 'edited':
        return editedImages.length
      default:
        return 0
    }
  }

  return (
    <aside className="flex h-full w-[160px] flex-col border-r border-border bg-card">
      <div className="p-4">
        <h1 className="text-lg font-semibold text-foreground">Retiro Running</h1>
        <p className="text-sm text-muted-foreground">Photo Pipeline</p>
      </div>

      <nav className="flex flex-col gap-1 px-2">
        {tabs.map((tab) => {
          const count = getCounts(tab.id)
          const isActive = currentTab === tab.id

          return (
            <button
              key={tab.id}
              onClick={() => setCurrentTab(tab.id)}
              className={cn(
                'flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-accent text-accent-foreground'
                  : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
              )}
            >
              <span className="flex items-center gap-2">
                {tab.icon}
                {tab.label}
              </span>
              <span
                className={cn(
                  'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-medium',
                  isActive ? 'bg-foreground text-background' : 'bg-muted text-muted-foreground'
                )}
              >
                {count}
              </span>
            </button>
          )
        })}
      </nav>
    </aside>
  )
}
