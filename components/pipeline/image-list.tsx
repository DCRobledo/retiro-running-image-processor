'use client'

import { cn } from '@/lib/utils'
import { usePipelineStore } from '@/lib/store'
import type { ImageFile, TabType } from '@/lib/types'
import { FileIcon } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'

const tabLabels: Record<TabType, string> = {
  selected: 'Selected Images',
  filtered: 'Filtered Images',
  edited: 'Edited Images',
}

export function ImageList() {
  const { currentTab, selectedImages, filteredImages, editedImages, selectedImage, setSelectedImage } =
    usePipelineStore()

  const getImages = (): ImageFile[] => {
    switch (currentTab) {
      case 'selected':
        return selectedImages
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
      <div className="border-b border-border px-4 py-3">
        <h2 className="text-sm font-medium text-foreground">{tabLabels[currentTab]}</h2>
      </div>

      <ScrollArea className="flex-1">
        <div className="flex flex-col">
          {images.map((image) => {
            const isActive = selectedImage?.name === image.name

            return (
              <button
                key={image.name}
                onClick={() => setSelectedImage(image)}
                className={cn(
                  'flex items-center gap-3 px-4 py-2.5 text-left transition-colors',
                  isActive ? 'bg-accent' : 'hover:bg-accent/50'
                )}
              >
                <FileIcon className="h-4 w-4 flex-shrink-0 text-muted-foreground" />
                <span className="truncate text-sm text-foreground">{image.name}</span>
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
