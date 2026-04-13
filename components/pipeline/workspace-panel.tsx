'use client'

import { usePipelineStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { FolderIcon, FileTextIcon, PlayIcon, RefreshCwIcon } from 'lucide-react'
import { LogsViewer } from './logs-viewer'
import { cn } from '@/lib/utils'

const statusConfig = {
  setup: { label: 'SETUP', message: 'Select a folder to begin', color: 'text-muted-foreground', bg: 'bg-muted' },
  'prompt-required': {
    label: 'PROMPT REQUIRED',
    message: 'Select a prompt file',
    color: 'text-muted-foreground',
    bg: 'bg-muted',
  },
  ready: { label: 'READY', message: 'Everything is ready', color: 'text-[#00786f]', bg: 'bg-[#f0fdfa]' },
  running: { label: 'RUNNING', message: 'Processing images...', color: 'text-[#00786f]', bg: 'bg-[#f0fdfa]' },
  success: { label: 'SUCCESS', message: 'Pipeline completed', color: 'text-[#00786f]', bg: 'bg-[#f0fdfa]' },
  error: { label: 'ERROR', message: 'An error occurred', color: 'text-destructive', bg: 'bg-destructive/10' },
}

export function WorkspacePanel() {
  const {
    status,
    workingFolder,
    promptFile,
    summary,
    setWorkingFolder,
    setPromptFile,
    runPipeline,
    refreshPreviews,
    setCurrentTab,
  } = usePipelineStore()

  const config = statusConfig[status]
  const canRun = status === 'ready' || status === 'success'
  const isRunning = status === 'running'

  const handleChooseFolder = () => {
    // In a real desktop app, this would open a native file picker
    // For web demo, we'll use a mock path
    const mockPath = '/Users/retiro/Photos/Marathon20'
    setWorkingFolder(mockPath)
  }

  const handleChoosePrompt = () => {
    // In a real desktop app, this would open a native file picker
    const mockPrompt = 'selection_prompt.txt'
    setPromptFile(mockPrompt)
  }

  const quickAccessFolders = [
    { id: 'input', label: 'Input', tab: 'selected' as const },
    { id: 'filtered', label: 'Filtered', tab: 'filtered' as const },
    { id: 'edited', label: 'Edited', tab: 'edited' as const },
    { id: 'debug', label: 'Debug', tab: null },
  ]

  return (
    <aside className="flex h-full w-[280px] flex-col border-l border-border bg-card">
      {/* Workspace Section */}
      <div className="p-4">
        <h3 className="text-sm font-semibold text-foreground">Workspace</h3>

        <div className="mt-4">
          <p className="text-xs text-muted-foreground">Working folder</p>
          <div className="mt-1.5 flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2">
            <FolderIcon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
            <span className="truncate text-sm text-foreground">
              {workingFolder || 'No folder selected'}
            </span>
          </div>
        </div>

        <div className="mt-4">
          <p className="text-xs text-muted-foreground">Prompt file</p>
          <div className="mt-1.5 flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2">
            <FileTextIcon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
            <span className="truncate text-sm text-foreground">
              {promptFile || 'No prompt selected'}
            </span>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <Button variant="outline" size="sm" className="flex-1" onClick={handleChooseFolder}>
            Choose folder
          </Button>
          <Button variant="outline" size="sm" className="flex-1" onClick={handleChoosePrompt}>
            Choose prompt
          </Button>
        </div>
      </div>

      <Separator />

      {/* Actions Section */}
      <div className="p-4">
        <h3 className="text-sm font-semibold text-foreground">Actions</h3>

        <div className="mt-4 flex flex-col gap-2">
          <Button
            className="w-full justify-center gap-2"
            disabled={!canRun || isRunning}
            onClick={() => runPipeline()}
          >
            <PlayIcon className="h-4 w-4" />
            {isRunning ? 'Running...' : 'Run pipeline'}
          </Button>

          <Button variant="outline" className="w-full justify-center gap-2" onClick={() => refreshPreviews()}>
            <RefreshCwIcon className={cn('h-4 w-4', isRunning && 'animate-spin')} />
            Refresh previews
          </Button>

          <LogsViewer />
        </div>

        <div className="mt-4">
          <p className="text-xs text-muted-foreground">Quick access</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            {quickAccessFolders.map((folder) => (
              <Button
                key={folder.id}
                variant="outline"
                size="sm"
                className="justify-center"
                onClick={() => folder.tab && setCurrentTab(folder.tab)}
              >
                {folder.label}
              </Button>
            ))}
          </div>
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

        <div className="mt-4 flex flex-col gap-2">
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
