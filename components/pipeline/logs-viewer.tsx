'use client'

import { usePipelineStore } from '@/lib/store'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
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
  const { logs } = usePipelineStore()

  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <TerminalIcon className="h-4 w-4" />
          View Logs
          {logs.length > 0 && (
            <span className="ml-1 rounded-full bg-muted px-1.5 py-0.5 text-xs font-medium">
              {logs.length}
            </span>
          )}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Pipeline Logs</DialogTitle>
          <DialogDescription>
            Output from the filter and edit scripts
          </DialogDescription>
        </DialogHeader>
        <ScrollArea className="h-[400px] rounded-md border border-border bg-muted/30 p-4">
          {logs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No logs yet. Run the pipeline to see output.</p>
          ) : (
            <div className="space-y-1 font-mono text-xs">
              {logs.map((line, index) => (
                <p key={index} className={cn('whitespace-pre-wrap', getLogColor(line))}>
                  {line}
                </p>
              ))}
            </div>
          )}
        </ScrollArea>
      </DialogContent>
    </Dialog>
  )
}
