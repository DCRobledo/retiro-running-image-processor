'use client'

import { useEffect, useState } from 'react'
import { usePipelineStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { XIcon, DownloadIcon, CheckCircle2Icon, XCircleIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react'
import Image from 'next/image'

export function PipelineResultModal() {
  const { status, editedImages, sessionId, logs, errorMessage, summary } = usePipelineStore()
  const [open, setOpen] = useState(false)
  const [activeIndex, setActiveIndex] = useState(0)

  // Auto-open when pipeline finishes
  useEffect(() => {
    if (status === 'success' || status === 'error') {
      setActiveIndex(0)
      setOpen(true)
    }
  }, [status])

  const handleDownload = () => {
    if (!sessionId) return
    window.open(`/api/images/download?sessionId=${sessionId}&folder=edited`, '_blank')
  }

  if (!open) return null

  const isSuccess = status === 'success'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) setOpen(false) }}
    >
      <div className="relative flex w-full max-w-3xl flex-col rounded-2xl border border-border bg-card shadow-2xl mx-4 max-h-[90vh]">

        {/* Header */}
        <div className={cn(
          'flex items-center justify-between rounded-t-2xl px-6 py-4 border-b border-border',
          isSuccess ? 'bg-primary/5' : 'bg-destructive/5'
        )}>
          <div className="flex items-center gap-3">
            {isSuccess
              ? <CheckCircle2Icon className="h-5 w-5 text-primary" />
              : <XCircleIcon className="h-5 w-5 text-destructive" />
            }
            <div>
              <h2 className={cn('text-base font-bold', isSuccess ? 'text-primary' : 'text-destructive')}>
                {isSuccess ? 'Pipeline completed' : 'Pipeline failed'}
              </h2>
              {isSuccess && (
                <p className="text-xs text-muted-foreground">
                  {summary.edited} image{summary.edited !== 1 ? 's' : ''} edited · {summary.rejected} rejected
                </p>
              )}
            </div>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <XIcon className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {isSuccess ? (
            <div className="p-6 flex flex-col gap-6">
              {/* Image carousel */}
              {editedImages.length > 0 && (
                <div className="flex flex-col gap-3">
                  {/* Main preview */}
                  <div className="relative aspect-square w-full overflow-hidden rounded-xl bg-muted">
                    {editedImages[activeIndex]?.url && (
                      <Image
                        src={editedImages[activeIndex].url}
                        alt={editedImages[activeIndex].name}
                        fill
                        className="object-cover"
                        sizes="672px"
                      />
                    )}
                    {/* Prev / Next */}
                    {editedImages.length > 1 && (
                      <>
                        <button
                          onClick={() => setActiveIndex((i) => (i - 1 + editedImages.length) % editedImages.length)}
                          className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white backdrop-blur-sm hover:bg-black/60 transition-colors"
                        >
                          <ChevronLeftIcon className="h-5 w-5" />
                        </button>
                        <button
                          onClick={() => setActiveIndex((i) => (i + 1) % editedImages.length)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-black/40 p-1.5 text-white backdrop-blur-sm hover:bg-black/60 transition-colors"
                        >
                          <ChevronRightIcon className="h-5 w-5" />
                        </button>
                        {/* Counter */}
                        <div className="absolute bottom-3 right-3 rounded-full bg-black/40 px-2.5 py-1 text-xs font-semibold text-white backdrop-blur-sm">
                          {activeIndex + 1} / {editedImages.length}
                        </div>
                      </>
                    )}
                  </div>

                  {/* Thumbnail strip */}
                  {editedImages.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto pb-1">
                      {editedImages.map((img, i) => (
                        <button
                          key={img.name}
                          onClick={() => setActiveIndex(i)}
                          className={cn(
                            'relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg border-2 transition-all',
                            i === activeIndex ? 'border-primary' : 'border-transparent opacity-60 hover:opacity-100'
                          )}
                        >
                          {img.url && (
                            <Image src={img.url} alt={img.name} fill className="object-cover" sizes="56px" />
                          )}
                        </button>
                      ))}
                    </div>
                  )}

                  <p className="text-center text-xs text-muted-foreground truncate">{editedImages[activeIndex]?.name}</p>
                </div>
              )}
            </div>
          ) : (
            /* Error: show logs */
            <div className="p-6 flex flex-col gap-4">
              {errorMessage && (
                <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
                  <p className="text-sm font-semibold text-destructive">{errorMessage}</p>
                </div>
              )}
              <div className="flex flex-col gap-1">
                <p className="text-xs font-bold tracking-wide text-muted-foreground">LOGS</p>
                <div className="rounded-lg border border-border bg-muted/50 p-4 font-mono text-xs text-foreground overflow-y-auto max-h-72">
                  {logs.length > 0
                    ? logs.map((line, i) => (
                        <p
                          key={i}
                          className={cn(
                            'leading-5',
                            line.includes('[ERROR]') && 'text-destructive',
                            line.includes('[WARN]') && 'text-amber-600',
                            line.includes('[INFO]') && 'text-muted-foreground',
                          )}
                        >
                          {line}
                        </p>
                      ))
                    : <p className="text-muted-foreground">No logs available.</p>
                  }
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-border px-6 py-4 rounded-b-2xl">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Close
          </Button>
          {isSuccess && (
            <Button
              className="gap-2 bg-primary hover:bg-primary/90"
              onClick={handleDownload}
              disabled={!sessionId || editedImages.length === 0}
            >
              <DownloadIcon className="h-4 w-4" />
              Download all
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
