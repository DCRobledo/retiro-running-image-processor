'use client'

import { usePipelineStore } from '@/lib/store'
import { ImageIcon } from 'lucide-react'
import Image from 'next/image'

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
}

export function ImagePreview() {
  const { selectedImage } = usePipelineStore()

  if (!selectedImage) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center bg-background">
        <ImageIcon className="h-16 w-16 text-muted-foreground/30" />
        <p className="mt-4 text-sm text-muted-foreground">Select an image to preview</p>
      </div>
    )
  }

  const resolution =
    selectedImage.width && selectedImage.height ? `${selectedImage.width} x ${selectedImage.height} px` : null

  return (
    <div className="flex flex-1 flex-col bg-background">
      <div className="relative flex flex-1 items-center justify-center overflow-hidden p-6">
        {selectedImage.url ? (
          <div className="relative h-full w-full">
            <Image
              src={selectedImage.url}
              alt={selectedImage.name}
              fill
              className="object-contain"
              sizes="(max-width: 1200px) 50vw, 600px"
              priority
            />
          </div>
        ) : (
          <div className="flex h-full w-full items-center justify-center rounded-lg bg-muted">
            <ImageIcon className="h-24 w-24 text-muted-foreground/30" />
          </div>
        )}
      </div>

      <div className="border-t border-border bg-card px-6 py-4">
        <h3 className="text-sm font-medium text-foreground">{selectedImage.name}</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {resolution && <span>{resolution}</span>}
          {resolution && selectedImage.size > 0 && <span className="mx-2">&#8226;</span>}
          {selectedImage.size > 0 && <span>{formatBytes(selectedImage.size)}</span>}
        </p>
      </div>
    </div>
  )
}
