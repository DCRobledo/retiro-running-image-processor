'use client'

import { cn } from '@/lib/utils'
import { usePipelineStore } from '@/lib/store'
import type { TabType } from '@/lib/types'
import { CheckCircle2, Filter, ImageIcon } from 'lucide-react'
import Image from 'next/image'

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
    <aside className="flex h-full w-[200px] flex-col border-r border-border bg-card">
      <div className="flex flex-col items-center gap-3 border-b border-border px-4 py-6">
        <div className="relative h-12 w-12">
          <Image
            src="/logo-rr.png"
            alt="Retiro Running Logo"
            fill
            className="object-contain"
            priority
          />
        </div>
        <div className="text-center">
          <h1 className="text-base font-bold text-primary">Retiro Running</h1>
          <p className="text-xs text-muted-foreground">Photo Pipeline</p>
        </div>
      </div>

      <nav className="flex flex-col gap-1 py-4">
        {tabs.map((tab) => {
          const count = getCounts(tab.id)
          const isActive = currentTab === tab.id

          return (
            <button
              key={tab.id}
              onClick={() => setCurrentTab(tab.id)}
              className={cn(
                'mx-2 flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-all duration-200',
                isActive
                  ? 'bg-primary text-white shadow-md'
                  : 'text-muted-foreground hover:bg-primary/10 hover:text-primary'
              )}
            >
              <span className="flex items-center gap-2">
                {tab.icon}
                {tab.label}
              </span>
              <span
                className={cn(
                  'flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-xs font-bold',
                  isActive ? 'bg-white text-primary' : 'bg-primary/20 text-primary'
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
