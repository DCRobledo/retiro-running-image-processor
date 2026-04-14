'use client'

import { cn } from '@/lib/utils'
import { usePipelineStore } from '@/lib/store'
import type { ImageFile, TabType } from '@/lib/types'
import { FileIcon, PinIcon } from 'lucide-react'
import { ScrollArea } from '@/components/ui/scroll-area'

const tabLabels: Record<TabType, string> = {
  selected: 'Uploaded Images',
  filtered: 'Filtered Images',
  edited: 'Edited Images',
  debug: 'Debug Images',
}

export function ImageList() {
  const { currentTab, uploadedImages, filteredImages, editedImages, debugImages, pinnedImages, selectedImage, setSelectedImage, togglePinnedImage } =
    usePipelineStore()

  const getImages = (): ImageFile[] => {
    switch (currentTab) {
      case 'selected':
        return uploadedImages
      case 'filtered':
        return filteredImages
      case 'edited':
        return editedImages
      case 'debug':
        return debugImages
      default:
        return []
    }
  }

  const images = getImages()
  const showPinControls = currentTab === 'selected'
  const isDebugTab = currentTab === 'debug'

  return (
    <div className="flex h-full w-[280px] flex-col border-r border-border bg-card">
      <div className="border-b border-border px-4 py-4">
        <h2 className={cn('text-xs font-bold tracking-wide', isDebugTab ? 'text-amber-500' : 'text-primary')}>{tabLabels[currentTab].toUpperCase()}</h2>
        {isDebugTab && (
          <p className="mt-1 text-xs text-muted-foreground">Raw output before post-processing</p>
        )}
        {showPinControls && pinnedImages.length > 0 && (
          <p className="mt-1 text-xs text-muted-foreground">
            {pinnedImages.length} pinned — will bypass AI filter
          </p>
        )}
      </div>

      <ScrollArea className="flex-1">
        <div className="flex flex-col gap-1 p-2">
          {images.map((image, index) => {
            const isActive = selectedImage?.name === image.name
            const isPinned = pinnedImages.includes(image.name)

            return (
              <div
                key={image.name}
                style={{ animationDelay: `${index * 30}ms` }}
                className={cn(
                  'group flex items-center gap-2 rounded-md px-3 py-2 transition-all duration-200 animate-fade-in-up',
                  isActive
                    ? isDebugTab ? 'bg-amber-500 shadow-md' : 'bg-primary shadow-md'
                    : isPinned
                      ? 'bg-primary/10'
                      : isDebugTab ? 'hover:bg-amber-50' : 'hover:bg-primary/10'
                )}
              >
                <button
                  className="flex flex-1 items-center gap-2 text-left min-w-0"
                  onClick={() => setSelectedImage(image)}
                >
                  <FileIcon className={cn('h-4 w-4 flex-shrink-0', isActive ? 'text-white' : 'text-muted-foreground')} />
                  <span className={cn('truncate text-sm font-medium', isActive ? 'text-white' : 'text-foreground')}>
                    {image.name}
                  </span>
                </button>

                {showPinControls && (
                  <button
                    onClick={(e) => { e.stopPropagation(); togglePinnedImage(image.name) }}
                    title={isPinned ? 'Unpin — allow AI filter' : 'Pin — bypass AI filter'}
                    className={cn(
                      'flex-shrink-0 rounded p-0.5 transition-all',
                      isPinned
                        ? 'text-primary opacity-100'
                        : isActive
                          ? 'text-white/70 opacity-100 hover:text-white'
                          : 'text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-primary'
                    )}
                  >
                    <PinIcon className={cn('h-3.5 w-3.5', 
                      isActive && isPinned && 'fill-white',
                      !isActive && isPinned && 'fill-primary',
                    )} />
                  </button>
                )}
              </div>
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
