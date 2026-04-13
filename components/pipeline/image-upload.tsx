'use client'

import { useCallback, useState } from 'react'
import { usePipelineStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { UploadIcon, XIcon, ImageIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export function ImageUpload() {
  const { sessionId, uploadedImages, addUploadedImages, clearUploadedImages, setSessionId } = usePipelineStore()
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      console.log('[v0] handleFiles called with', files.length, 'files')
      const imageFiles = Array.from(files).filter((file) =>
        file.type.startsWith('image/')
      )

      console.log('[v0] Filtered to', imageFiles.length, 'image files')

      if (imageFiles.length === 0) return

      setIsUploading(true)

      try {
        // Get or create session ID
        let currentSessionId = sessionId
        if (!currentSessionId) {
          currentSessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
          setSessionId(currentSessionId)
        }
        console.log('[v0] Using session ID:', currentSessionId)

        const formData = new FormData()
        formData.append('sessionId', currentSessionId)
        imageFiles.forEach((file) => {
          formData.append('files', file)
        })

        console.log('[v0] Sending upload request...')
        const response = await fetch('/api/images/upload', {
          method: 'POST',
          body: formData,
        })

        const result = await response.json()
        console.log('[v0] Upload response:', response.status, result)

        if (response.ok && result.images) {
          console.log('[v0] Adding uploaded images to store:', result.images.length)
          addUploadedImages(result.images)
        }
      } catch (error) {
        console.error('[v0] Upload failed:', error)
      } finally {
        setIsUploading(false)
      }
    },
    [sessionId, addUploadedImages, setSessionId]
  )

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault()
      setIsDragging(false)
      handleFiles(e.dataTransfer.files)
    },
    [handleFiles]
  )

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }, [])

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }, [])

  const handleInputChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      console.log('[v0] Input change event fired')
      console.log('[v0] Files from input:', e.target.files?.length)
      if (e.target.files && e.target.files.length > 0) {
        handleFiles(e.target.files)
      }
    },
    [handleFiles]
  )

  if (uploadedImages.length > 0) {
    return (
      <div className="rounded-lg border border-border bg-background p-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-muted-foreground" />
            <span className="text-sm text-foreground">
              {uploadedImages.length} image{uploadedImages.length !== 1 ? 's' : ''} uploaded
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2 text-muted-foreground hover:text-destructive"
            onClick={clearUploadedImages}
          >
            <XIcon className="h-4 w-4" />
            <span className="sr-only">Clear images</span>
          </Button>
        </div>
        <label className="mt-2 block">
          <input
            type="file"
            multiple
            accept="image/*"
            className="hidden"
            onChange={handleInputChange}
            disabled={isUploading}
          />
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            disabled={isUploading}
            asChild
          >
            <span className="cursor-pointer">
              {isUploading ? 'Uploading...' : 'Add more images'}
            </span>
          </Button>
        </label>
      </div>
    )
  }

  return (
    <label
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 transition-colors',
        isDragging
          ? 'border-primary bg-primary/5'
          : 'border-border bg-background hover:border-primary/50 hover:bg-muted/50',
        isUploading && 'pointer-events-none opacity-50'
      )}
    >
      <input
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={handleInputChange}
        disabled={isUploading}
      />
      <UploadIcon className="h-8 w-8 text-muted-foreground" />
      <p className="mt-2 text-sm font-medium text-foreground">
        {isUploading ? 'Uploading...' : 'Drop images here'}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">or click to browse</p>
    </label>
  )
}
