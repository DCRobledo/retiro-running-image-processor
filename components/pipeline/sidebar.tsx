'use client'

import { useRef, useEffect } from 'react'
import { cn } from '@/lib/utils'
import { usePipelineStore } from '@/lib/store'
import type { TabType } from '@/lib/types'
import { CheckCircle2, Filter, ImageIcon, FileTextIcon, XIcon, UploadIcon, BugIcon } from 'lucide-react'
import Image from 'next/image'
import { Separator } from '@/components/ui/separator'
import { Button } from '@/components/ui/button'
import { ImageUpload } from './image-upload'

const tabs: { id: TabType; label: string; icon: React.ReactNode }[] = [
  { id: 'selected', label: 'Uploaded', icon: <CheckCircle2 className="h-4 w-4" /> },
  { id: 'filtered', label: 'Filtered', icon: <Filter className="h-4 w-4" /> },
  { id: 'edited', label: 'Edited', icon: <ImageIcon className="h-4 w-4" /> },
  { id: 'debug', label: 'Debug', icon: <BugIcon className="h-4 w-4" /> },
]

export function Sidebar() {
  const {
    currentTab,
    setCurrentTab,
    uploadedImages,
    filteredImages,
    editedImages,
    debugImages,
    promptFile,
    isDefaultPrompt,
    status,
    loadDefaultPrompt,
    setPromptFile,
    clearPromptFile,
  } = usePipelineStore()

  const fileInputRef = useRef<HTMLInputElement>(null)
  const isRunning = status === 'running'

  useEffect(() => {
    loadDefaultPrompt()
  }, [loadDefaultPrompt])

  const handlePromptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setPromptFile(file)
      e.target.value = ''
    }
  }

  const getCounts = (tab: TabType): number => {
    switch (tab) {
      case 'selected': return uploadedImages.length
      case 'filtered': return filteredImages.length
      case 'edited':   return editedImages.length
      case 'debug':    return debugImages.length
      default:         return 0
    }
  }

  return (
    <aside className="flex h-full w-[240px] flex-col border-r border-border bg-card overflow-hidden">
      {/* Logo + branding */}
      <div className="flex flex-col items-center gap-3 border-b border-border px-4 py-5">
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

      <div className="flex-1 overflow-y-auto">
        {/* Tab navigation */}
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
                  tab.id === 'debug'
                    ? isActive
                      ? 'bg-amber-500 text-white shadow-md'
                      : 'text-amber-600 hover:bg-amber-50'
                    : isActive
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
                    tab.id === 'debug'
                      ? isActive ? 'bg-white text-amber-500' : 'bg-amber-100 text-amber-600'
                      : isActive ? 'bg-white text-primary' : 'bg-primary/20 text-primary'
                  )}
                >
                  {count}
                </span>
              </button>
            )
          })}
        </nav>

        <Separator />

        {/* Upload */}
        <div className="p-4">
          <h3 className="text-xs font-bold tracking-wide text-primary mb-3">IMAGES</h3>
          <ImageUpload />
        </div>

        <Separator />

        {/* Prompt */}
        <div className="p-4 pb-6">
          <h3 className="text-xs font-bold tracking-wide text-primary mb-3">SELECTION PROMPT</h3>

          <input
            ref={fileInputRef}
            type="file"
            accept=".txt,.md"
            className="hidden"
            onChange={handlePromptFileChange}
            disabled={isRunning}
          />

          {isDefaultPrompt && !promptFile && (
            <div className="rounded-md border border-primary/20 bg-primary/5 p-2.5">
              <div className="flex items-center gap-2">
                <FileTextIcon className="h-4 w-4 flex-shrink-0 text-primary" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-primary">Default prompt active</p>
                  <p className="text-xs text-muted-foreground truncate">photo_filter.md</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 h-7 w-full justify-start gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => fileInputRef.current?.click()}
                disabled={isRunning}
              >
                <UploadIcon className="h-3 w-3" />
                Upload custom prompt
              </Button>
            </div>
          )}

          {promptFile && (
            <div className="rounded-md border border-border bg-muted/50 p-2.5">
              <div className="flex items-center gap-2">
                <FileTextIcon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-semibold text-foreground">Custom prompt</p>
                  <p className="text-xs text-muted-foreground truncate">{promptFile.name}</p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 flex-shrink-0"
                  onClick={clearPromptFile}
                  disabled={isRunning}
                  title="Revert to default prompt"
                >
                  <XIcon className="h-3.5 w-3.5" />
                </Button>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2 h-7 w-full justify-start gap-1.5 text-xs text-muted-foreground hover:text-foreground"
                onClick={() => fileInputRef.current?.click()}
                disabled={isRunning}
              >
                <UploadIcon className="h-3 w-3" />
                Replace prompt file
              </Button>
            </div>
          )}

          {!isDefaultPrompt && !promptFile && (
            <Button
              variant="outline"
              className="w-full justify-start gap-2"
              onClick={() => fileInputRef.current?.click()}
              disabled={isRunning}
            >
              <FileTextIcon className="h-4 w-4" />
              Choose prompt file
            </Button>
          )}
        </div>
      </div>
    </aside>
  )
}
