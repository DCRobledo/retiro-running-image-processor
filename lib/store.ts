'use client'

import { create } from 'zustand'
import type { PipelineState, PipelineActions, TabType, ImageFile, PipelineStatus } from './types'

const initialState: PipelineState = {
  status: 'setup',
  workingFolder: null,
  promptFile: null,
  selectedImages: [],
  filteredImages: [],
  editedImages: [],
  debugImages: [],
  currentTab: 'selected',
  selectedImage: null,
  summary: {
    input: 0,
    filtered: 0,
    edited: 0,
    debug: 0,
    selected: 0,
    rejected: 0,
    errors: 0,
  },
  errorMessage: null,
  logs: [],
}

function calculateStatus(folder: string | null, prompt: string | null, currentStatus: PipelineStatus): PipelineStatus {
  if (currentStatus === 'running' || currentStatus === 'success' || currentStatus === 'error') {
    return currentStatus
  }
  if (!folder) return 'setup'
  if (!prompt) return 'prompt-required'
  return 'ready'
}

export const usePipelineStore = create<PipelineState & PipelineActions>((set, get) => ({
  ...initialState,

  setWorkingFolder: (folder: string) => {
    const { promptFile, status } = get()
    set({
      workingFolder: folder,
      status: calculateStatus(folder, promptFile, 'setup'),
    })
    // Auto-load images when folder is set
    get().refreshPreviews()
  },

  setPromptFile: (file: string) => {
    const { workingFolder, status } = get()
    set({
      promptFile: file,
      status: calculateStatus(workingFolder, file, 'setup'),
    })
  },

  setCurrentTab: (tab: TabType) => {
    const state = get()
    let images: ImageFile[] = []
    
    switch (tab) {
      case 'selected':
        images = state.selectedImages
        break
      case 'filtered':
        images = state.filteredImages
        break
      case 'edited':
        images = state.editedImages
        break
    }
    
    set({
      currentTab: tab,
      selectedImage: images.length > 0 ? images[0] : null,
    })
  },

  setSelectedImage: (image: ImageFile | null) => {
    set({ selectedImage: image })
  },

  runPipeline: async () => {
    const { workingFolder, promptFile } = get()
    if (!workingFolder || !promptFile) return

    set({ status: 'running', logs: [], errorMessage: null })

    try {
      const response = await fetch('/api/pipeline/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workingFolder, promptFile }),
      })

      const result = await response.json()

      if (!response.ok) {
        throw new Error(result.error || 'Pipeline failed')
      }

      set({
        status: 'success',
        logs: result.logs || [],
        summary: result.summary || get().summary,
      })

      // Refresh previews and switch to edited tab
      await get().refreshPreviews()
      get().setCurrentTab('edited')
    } catch (error) {
      set({
        status: 'error',
        errorMessage: error instanceof Error ? error.message : 'Unknown error occurred',
      })
    }
  },

  refreshPreviews: async () => {
    const { workingFolder } = get()
    if (!workingFolder) return

    try {
      const response = await fetch('/api/images/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workingFolder }),
      })

      const result = await response.json()

      if (response.ok) {
        const selectedImages = result.selected || []
        const filteredImages = result.filtered || []
        const editedImages = result.edited || []
        const debugImages = result.debug || []

        set({
          selectedImages,
          filteredImages,
          editedImages,
          debugImages,
          selectedImage: selectedImages.length > 0 ? selectedImages[0] : null,
          summary: {
            input: selectedImages.length,
            filtered: filteredImages.length,
            edited: editedImages.length,
            debug: debugImages.length,
            selected: filteredImages.length,
            rejected: selectedImages.length - filteredImages.length,
            errors: 0,
          },
        })
      }
    } catch (error) {
      console.error('Failed to refresh previews:', error)
    }
  },

  reset: () => {
    set(initialState)
  },
}))
