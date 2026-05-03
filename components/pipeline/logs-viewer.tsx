'use client'

import { useEffect, useRef } from 'react'
import { usePipelineStore } from '@/lib/store'
import { ScrollArea } from '@/components/ui/scroll-area'
import { TerminalIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

function getLogColor(line: string): string {
  if (line.includes('[ERROR]') || line.includes('ERROR')) {
    return 'text-destructive'
  }
  if (line.includes('[WARN]') || line.includes('WARN')) {
    return 'text-yellow-600'
  }
  if (line.includes('[SUCCESS]') || line.includes('SUCCESS')) {
    return 'text-success'
  }
  if (line.includes('[INFO]')) {
    return 'text-muted-foreground'
  }
  if (line.includes('[FILTER]')) {
    return 'text-blue-600'
  }
  if (line.includes('[EDIT]')) {
    return 'text-teal-600'
  }
  return 'text-foreground'
}

export function LogsViewer() {
  const { logs, status } = usePipelineStore()
  const wrapperRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const viewport = wrapper.querySelector(
      '[data-slot="scroll-area-viewport"]'
    ) as HTMLElement | null
    if (viewport) viewport.scrollTop = viewport.scrollHeight
  }, [logs])

  const isRunning = status === 'running'

  return (
    <div className="flex flex-col bg-muted/20">
      <div className="flex items-center justify-between border-b border-border px-4 py-2">
        <div className="flex items-center gap-2">
          <TerminalIcon className="h-3.5 w-3.5 text-muted-foreground" />
          <span className="text-xs font-bold tracking-wide text-foreground">LOGS</span>
          {isRunning && (
            <span className="flex h-1.5 w-1.5 animate-pulse rounded-full bg-primary" />
          )}
        </div>
        <span className="text-xs text-muted-foreground">{logs.length}</span>
      </div>
      <div ref={wrapperRef}>
        <ScrollArea className="h-56">
          <div className="px-4 py-3">
            {logs.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No logs yet. Run the pipeline to see output.
              </p>
            ) : (
              <div className="space-y-0.5 font-mono text-xs leading-relaxed">
                {logs.map((line, index) => (
                  <p
                    key={index}
                    className={cn('whitespace-pre-wrap break-words', getLogColor(line))}
                  >
                    {line}
                  </p>
                ))}
              </div>
            )}
          </div>
        </ScrollArea>
      </div>
    </div>
  )
}
