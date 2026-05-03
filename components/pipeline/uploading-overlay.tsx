'use client'

import { usePipelineStore } from '@/lib/store'
import { Loader2Icon } from 'lucide-react'

export function UploadingOverlay() {
  const { isUploading, uploadProgress } = usePipelineStore()

  if (!isUploading) return null

  const pct =
    uploadProgress && uploadProgress.total > 0
      ? Math.round((uploadProgress.current / uploadProgress.total) * 100)
      : null

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Uploading images"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/70 backdrop-blur-sm"
    >
      <div className="flex w-[320px] flex-col items-center gap-4 rounded-xl border border-border bg-card p-6 shadow-xl">
        <Loader2Icon className="h-10 w-10 animate-spin text-primary" />
        <div className="text-center">
          <p className="text-base font-semibold text-foreground">Uploading images</p>
          <p className="mt-1 text-sm text-muted-foreground">
            {uploadProgress
              ? `Preparing ${uploadProgress.current} of ${uploadProgress.total}…`
              : 'Preparing files…'}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Please don&apos;t close this tab.
          </p>
        </div>
        {pct !== null && (
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className="h-full bg-primary transition-all duration-200"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
      </div>
    </div>
  )
}
