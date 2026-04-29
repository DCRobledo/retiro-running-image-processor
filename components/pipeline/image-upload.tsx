'use client'

import { useCallback, useState, useRef } from 'react'
import { usePipelineStore } from '@/lib/store'
import { Button } from '@/components/ui/button'
import { UploadIcon, XIcon, ImageIcon } from 'lucide-react'
import { cn } from '@/lib/utils'
import Image from 'next/image'

export function ImageUpload() {
  const { sessionId, uploadedImages, addUploadedImages, clearUploadedImages, setSessionId } = usePipelineStore()
  const [isDragging, setIsDragging] = useState(false)
  const [isUploading, setIsUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const addMoreInputRef = useRef<HTMLInputElement>(null)

  const handleFiles = useCallback(
    async (files: FileList | File[]) => {
      const imageFiles = Array.from(files).filter((file) => {
        if (file.type.startsWith('image/')) return true
        // Chrome/Edge on Windows often report an empty type for HEIC/HEIF —
        // fall back to extension so we don't silently drop iPhone photos.
        return /\.(heic|heif)$/i.test(file.name)
      })

      if (imageFiles.length === 0) return

      setIsUploading(true)

      try {
        // Get or create session ID
        let currentSessionId = sessionId
        if (!currentSessionId) {
          currentSessionId = `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
          setSessionId(currentSessionId)
        }

        const processedFiles = await Promise.all(
          imageFiles.map(async (file) => {
            const isHeic =
              /\.(heic|heif)$/i.test(file.name) ||
              file.type === 'image/heic' ||
              file.type === 'image/heif'
            if (!isHeic) return file

            // sharp on the server isn't built with libheif, and next/image can't
            // render HEIC, so convert to JPEG in the browser before upload.
            const { default: heic2any } = await import('heic2any')
            const converted = await heic2any({
              blob: file,
              toType: 'image/jpeg',
              quality: 0.92,
            })
            const jpegBlob = Array.isArray(converted) ? converted[0] : converted
            const jpegName = file.name.replace(/\.(heic|heif)$/i, '.jpg')
            return new File([jpegBlob], jpegName, {
              type: 'image/jpeg',
              lastModified: file.lastModified,
            })
          })
        )

        const formData = new FormData()
        formData.append('sessionId', currentSessionId)
        processedFiles.forEach((file) => {
          formData.append('files', file)
        })

        const response = await fetch('/api/images/upload', {
          method: 'POST',
          body: formData,
        })

        const result = await response.json()

        if (response.ok && result.images) {
          addUploadedImages(result.images)
        }
      } catch (error) {
        console.error('Upload failed:', error)
      } finally {
        setIsUploading(false)
        // Reset file inputs so the same file can be selected again
        if (fileInputRef.current) fileInputRef.current.value = ''
        if (addMoreInputRef.current) addMoreInputRef.current.value = ''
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
      if (e.target.files && e.target.files.length > 0) {
        handleFiles(e.target.files)
      }
    },
    [handleFiles]
  )

  const handleClick = useCallback(() => {
    fileInputRef.current?.click()
  }, [])

  const handleAddMoreClick = useCallback(() => {
    addMoreInputRef.current?.click()
  }, [])

  if (uploadedImages.length > 0) {
    return (
      <div className="rounded-lg border border-primary/20 bg-gradient-to-br from-primary/5 to-transparent p-3">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-primary" />
            <span className="text-sm font-medium text-foreground">
              {uploadedImages.length} image{uploadedImages.length !== 1 ? 's' : ''} uploaded
            </span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-muted-foreground hover:text-destructive"
            onClick={clearUploadedImages}
          >
            <XIcon className="h-3.5 w-3.5" />
          </Button>
        </div>

        {/* Thumbnail grid */}
        <div className="mb-3 grid grid-cols-3 gap-2">
          {uploadedImages.slice(0, 6).map((image) => (
            <div key={image.name} className="relative aspect-square overflow-hidden rounded-md border border-primary/20 bg-muted">
              {image.url && (
                <Image
                  src={image.url}
                  alt={image.name}
                  fill
                  className="object-cover"
                  sizes="80px"
                />
              )}
            </div>
          ))}
          {uploadedImages.length > 6 && (
            <div className="relative aspect-square flex items-center justify-center rounded-md border border-primary/20 bg-muted">
              <span className="text-xs font-medium text-muted-foreground">+{uploadedImages.length - 6}</span>
            </div>
          )}
        </div>

        <input
          ref={addMoreInputRef}
          type="file"
          multiple
          accept="image/*,.heic,.heif"
          className="hidden"
          onChange={handleInputChange}
          disabled={isUploading}
        />
        <Button
          variant="outline"
          size="sm"
          className="w-full"
          disabled={isUploading}
          onClick={handleAddMoreClick}
        >
          {isUploading ? 'Uploading...' : '+ Add more images'}
        </Button>
      </div>
    )
  }

  return (
    <div
      onClick={handleClick}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-8 transition-all duration-200',
        isDragging
          ? 'border-primary bg-primary/10 scale-105'
          : 'border-primary/30 bg-primary/5 hover:border-primary/50 hover:bg-primary/10',
        isUploading && 'pointer-events-none opacity-50'
      )}
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="image/*"
        className="hidden"
        onChange={handleInputChange}
        disabled={isUploading}
      />
      <div className={cn('rounded-full p-3 transition-colors', isDragging ? 'bg-primary' : 'bg-primary/20')}>
        <UploadIcon className={cn('h-6 w-6 transition-colors', isDragging ? 'text-white' : 'text-primary')} />
      </div>
      <p className="mt-3 text-sm font-semibold text-foreground">
        {isUploading ? 'Uploading images...' : 'Drop images here to upload'}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">or click to browse from your computer</p>
    </div>
  )
}
