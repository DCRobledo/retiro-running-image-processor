'use client'

import { useRef } from 'react'
import { usePipelineStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { PlayIcon, RefreshCwIcon, DownloadIcon, FileTextIcon, XIcon } from 'lucide-react'
import { LogsViewer } from './logs-viewer'
import { ImageUpload } from './image-upload'
import { cn } from '@/lib/utils'

const statusConfig = {
  setup: { label: 'SETUP', message: 'Upload images to begin', color: 'text-muted-foreground', bg: 'bg-muted/50', icon: '⚙️' },
  'prompt-required': {
    label: 'PROMPT REQUIRED',
    message: 'Enter a selection prompt',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
    icon: '📝',
  },
  ready: { label: 'READY', message: 'Everything is ready to process', color: 'text-primary', bg: 'bg-primary/10', icon: '✓' },
  running: { label: 'RUNNING', message: 'Processing images...', color: 'text-primary', bg: 'bg-primary/10', icon: '⚡' },
  success: { label: 'SUCCESS', message: 'Pipeline completed successfully', color: 'text-primary', bg: 'bg-primary/10', icon: '✓' },
  error: { label: 'ERROR', message: 'An error occurred', color: 'text-destructive', bg: 'bg-destructive/10', icon: '✕' },
}

export function WorkspacePanel() {
  const {
    status,
    sessionId,
    promptFile,
    summary,
    editedImages,
    setPromptFile,
    clearPromptFile,
    runPipeline,
    refreshPreviews,
  } = usePipelineStore()

  const fileInputRef = useRef<HTMLInputElement>(null)

  const handlePromptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setPromptFile(file)
    }
  }

  const handleChoosePromptFile = () => {
    fileInputRef.current?.click()
  }

  const config = statusConfig[status]
  const canRun = status === 'ready' || status === 'success'
  const isRunning = status === 'running'
  const canDownload = status === 'success' && editedImages.length > 0

  const handleDownload = () => {
    if (!sessionId) return
    window.open(`/api/images/download?sessionId=${sessionId}&folder=edited`, '_blank')
  }

  return (
    <aside className="flex h-full w-[280px] flex-col border-l border-border bg-card">
      {/* Upload Section */}
      <div className="p-4">
        <h3 className="text-sm font-semibold text-foreground">Images</h3>
        <div className="mt-3">
          <ImageUpload />
        </div>
      </div>

      <Separator />

      {/* Prompt Section */}
      <div className="p-4">
        <h3 className="text-sm font-semibold text-foreground">Selection Prompt</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Upload a text file with selection criteria
        </p>
        
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md"
          className="hidden"
          onChange={handlePromptFileChange}
          disabled={isRunning}
        />
        
        {promptFile ? (
          <div className="mt-3 flex items-center gap-2 rounded-md border border-border bg-muted/50 p-2">
            <FileTextIcon className="h-4 w-4 text-muted-foreground" />
            <span className="flex-1 truncate text-sm text-foreground">{promptFile.name}</span>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={clearPromptFile}
              disabled={isRunning}
            >
              <XIcon className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <Button
            variant="outline"
            className="mt-3 w-full justify-start gap-2"
            onClick={handleChoosePromptFile}
            disabled={isRunning}
          >
            <FileTextIcon className="h-4 w-4" />
            Choose prompt file
          </Button>
        )}
      </div>

      <Separator />

      {/* Actions Section */}
      <div className="p-4">
        <h3 className="text-sm font-semibold text-foreground">Actions</h3>

        <div className="mt-3 flex flex-col gap-2">
          <Button
            className="w-full justify-center gap-2 bg-primary hover:bg-primary/90"
            disabled={!canRun || isRunning}
            onClick={() => runPipeline()}
          >
            <PlayIcon className="h-4 w-4" />
            {isRunning ? 'Processing...' : 'Run pipeline'}
          </Button>

          <Button
            variant="outline"
            className="w-full justify-center gap-2"
            onClick={() => refreshPreviews()}
            disabled={isRunning}
          >
            <RefreshCwIcon className={cn('h-4 w-4', isRunning && 'animate-spin')} />
            Refresh previews
          </Button>

          <Button
            variant="outline"
            className="w-full justify-center gap-2"
            disabled={!canDownload}
            onClick={handleDownload}
          >
            <DownloadIcon className="h-4 w-4" />
            Download edited
          </Button>

          <LogsViewer />
        </div>
      </div>

      <Separator />

      {/* Status Section */}
      <div className={cn('mx-4 mt-4 rounded-lg border border-current/10 p-3 transition-all', config.bg)}>
        <div className="flex items-start gap-2">
          <span className="text-base">{config.icon}</span>
          <div className="flex-1">
            <p className={cn('text-xs font-bold tracking-wide', config.color)}>{config.label}</p>
            <p className={cn('mt-1 text-sm', config.color)}>{config.message}</p>
          </div>
        </div>
        {isRunning && (
          <div className="mt-3 h-1 w-full overflow-hidden rounded-full bg-primary/20">
            <div className="h-full w-full animate-pulse bg-primary"></div>
          </div>
        )}
      </div>

      {/* Summary Section */}
      <div className="flex-1 border-t border-border px-4 py-4">
        <h3 className="text-xs font-bold tracking-wide text-primary">SUMMARY</h3>

        <div className="mt-4 flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-3">
            <SummaryCard label="Input" value={summary.input} />
            <SummaryCard label="Filtered" value={summary.filtered} />
            <SummaryCard label="Edited" value={summary.edited} />
            <SummaryCard label="Debug" value={summary.debug} />
          </div>
          <div className="border-t border-border pt-3">
            <div className="grid grid-cols-3 gap-2">
              <SummaryCard label="Selected" value={summary.selected} color="text-primary" bg="bg-primary/10" />
              <SummaryCard label="Rejected" value={summary.rejected} />
              <SummaryCard label="Errors" value={summary.errors} color={summary.errors > 0 ? 'text-destructive' : undefined} />
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}

function SummaryCard({ label, value, color, bg }: { label: string; value: number; color?: string; bg?: string }) {
  return (
    <div className={cn('rounded-lg border border-border p-2 text-center', bg)}>
      <span className={cn('text-xs font-semibold text-muted-foreground', color)}>{label}</span>
      <p className={cn('text-lg font-bold text-foreground', color)}>{value}</p>
    </div>
  )
}

function SummaryRow({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className={cn('text-muted-foreground', color)}>{label}</span>
      <span className={cn('font-medium text-foreground', color)}>{value}</span>
    </div>
  )
}
