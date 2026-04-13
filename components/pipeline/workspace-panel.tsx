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
  setup: { label: 'SETUP', message: 'Upload images to begin', color: 'text-muted-foreground', bg: 'bg-muted' },
  'prompt-required': {
    label: 'PROMPT REQUIRED',
    message: 'Enter a selection prompt',
    color: 'text-amber-600',
    bg: 'bg-amber-50',
  },
  ready: { label: 'READY', message: 'Everything is ready', color: 'text-[#00786f]', bg: 'bg-[#f0fdfa]' },
  running: { label: 'RUNNING', message: 'Processing images...', color: 'text-[#00786f]', bg: 'bg-[#f0fdfa]' },
  success: { label: 'SUCCESS', message: 'Pipeline completed', color: 'text-[#00786f]', bg: 'bg-[#f0fdfa]' },
  error: { label: 'ERROR', message: 'An error occurred', color: 'text-destructive', bg: 'bg-destructive/10' },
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
            className="w-full justify-center gap-2"
            disabled={!canRun || isRunning}
            onClick={() => runPipeline()}
          >
            <PlayIcon className="h-4 w-4" />
            {isRunning ? 'Running...' : 'Run pipeline'}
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
      <div className={cn('mx-4 mt-4 rounded-lg p-3', config.bg)}>
        <p className={cn('text-xs font-semibold', config.color)}>{config.label}</p>
        <p className={cn('mt-0.5 text-sm', config.color)}>{config.message}</p>
      </div>

      {/* Summary Section */}
      <div className="flex-1 p-4">
        <h3 className="text-sm font-semibold text-foreground">Summary</h3>

        <div className="mt-3 flex flex-col gap-2">
          <SummaryRow label="Input" value={summary.input} />
          <SummaryRow label="Filtered" value={summary.filtered} />
          <SummaryRow label="Edited" value={summary.edited} />
          <SummaryRow label="Debug" value={summary.debug} />
          <Separator className="my-1" />
          <SummaryRow label="Selected" value={summary.selected} color="text-[#00a63e]" />
          <SummaryRow label="Rejected" value={summary.rejected} />
          <SummaryRow label="Errors" value={summary.errors} color={summary.errors > 0 ? 'text-destructive' : undefined} />
        </div>
      </div>
    </aside>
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
