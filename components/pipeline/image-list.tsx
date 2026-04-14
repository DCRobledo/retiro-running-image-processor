'use client'

import { cn } from '@/lib/utils'
import { usePipelineStore } from '@/lib/store'
import type { ImageFile, TabType } from '@/lib/types'
import { FileIcon } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'

const tabLabels: Record<TabType, string> = {
  selected: 'Uploaded Images',
  filtered: 'Filtered Images',
  edited: 'Edited Images',
}

export function ImageList() {
  const { currentTab, uploadedImages, filteredImages, editedImages, selectedImage, setSelectedImage } =
    usePipelineStore()

  const getImages = (): ImageFile[] => {
    switch (currentTab) {
      case 'selected':
        return uploadedImages
      case 'filtered':
        return filteredImages
      case 'edited':
        return editedImages
      default:
        return []
    }
  }

  const images = getImages()

  return (
    <div className="flex h-full w-[280px] flex-col border-r border-border bg-card">
      <div className="border-b border-border px-4 py-4">
        <h2 className="text-xs font-bold tracking-wide text-primary">{tabLabels[currentTab].toUpperCase()}</h2>
      </div>

      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-1 p-2">
          {images.map((image, index) => {
            const isActive = selectedImage?.name === image.name

            return (
              <button
                key={image.name}
                onClick={() => setSelectedImage(image)}
                style={{
                  animationDelay: `${index * 30}ms`,
                }}
                className={cn(
                  'flex items-center gap-3 rounded-md px-3 py-2 text-left transition-all duration-200 animate-fade-in-up',
                  isActive
                    ? 'bg-primary text-white shadow-md'
                    : 'text-foreground hover:bg-primary/10'
                )}
              >
                <FileIcon className={cn('h-4 w-4 flex-shrink-0', isActive ? 'text-white' : 'text-muted-foreground')} />
                <span className={cn('truncate text-sm font-medium', isActive ? 'text-white' : 'text-foreground')}>
                  {image.name}
                </span>
              </button>
            )
          })}

          {images.length === 0 && (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">No images found</div>
          )}
        </div>
      </ScrollArea>
    </div>
  )
}
