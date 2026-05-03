'use client'

import { create } from 'zustand'
import type { PipelineState, PipelineActions, TabType, ImageFile, PipelineStatus } from './types'

function generateSessionId(): string {
  return `session_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`
}

const initialState: PipelineState = {
  status: 'setup',
  sessionId: null,
  promptFile: null,
  promptContent: '',
  isDefaultPrompt: false,
  uploadedImages: [],
  filteredImages: [],
  editedImages: [],
  debugImages: [],
  pinnedImages: [],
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
  isUploading: false,
  uploadProgress: null,
}

function calculateStatus(
  hasImages: boolean,
  hasPrompt: boolean,
  currentStatus: PipelineStatus
): PipelineStatus {
  if (currentStatus === 'running' || currentStatus === 'success' || currentStatus === 'error') {
    return currentStatus
  }
  if (!hasImages) return 'setup'
  if (!hasPrompt) return 'prompt-required'
  return 'ready'
}

export const usePipelineStore = create<PipelineState & PipelineActions>((set, get) => ({
  ...initialState,

  setSessionId: (id: string) => {
    set({ sessionId: id })
  },

  loadDefaultPrompt: async () => {
    try {
      const response = await fetch('/api/prompt/default')
      if (!response.ok) return
      const { content } = await response.json()
      const { uploadedImages } = get()
      const hasImages = uploadedImages.length > 0
      set({
        promptFile: null,
        promptContent: content,
        isDefaultPrompt: true,
        status: calculateStatus(hasImages, content.trim().length > 0, 'setup'),
      })
    } catch {
      // Silently fail — user can still upload a custom prompt
    }
  },

  setPromptFile: async (file: File) => {
    const { uploadedImages } = get()
    const hasImages = uploadedImages.length > 0
    
    // Read the file content
    const content = await file.text()
    
    set({
      promptFile: file,
      promptContent: content,
      isDefaultPrompt: false,
      status: calculateStatus(hasImages, content.trim().length > 0, 'setup'),
    })
  },

  clearPromptFile: async () => {
    // When clearing a custom prompt, fall back to the default
    const { uploadedImages } = get()
    const hasImages = uploadedImages.length > 0
    try {
      const response = await fetch('/api/prompt/default')
      if (response.ok) {
        const { content } = await response.json()
        set({
          promptFile: null,
          promptContent: content,
          isDefaultPrompt: true,
          status: calculateStatus(hasImages, content.trim().length > 0, 'setup'),
        })
        return
      }
    } catch {
      // Fall through to clearing
    }
    set({
      promptFile: null,
      promptContent: '',
      isDefaultPrompt: false,
      status: calculateStatus(hasImages, false, 'setup'),
    })
  },

  togglePinnedImage: (filename: string) => {
    const { pinnedImages } = get()
    const isPinned = pinnedImages.includes(filename)
    set({
      pinnedImages: isPinned
        ? pinnedImages.filter((f) => f !== filename)
        : [...pinnedImages, filename],
    })
  },

  addUploadedImages: (images: ImageFile[]) => {
    const { uploadedImages, promptContent, sessionId } = get()
    const newImages = [...uploadedImages, ...images]
    const hasPrompt = promptContent.trim().length > 0
    
    // Generate session ID if not already set
    const newSessionId = sessionId || generateSessionId()
    
    set({
      uploadedImages: newImages,
      sessionId: newSessionId,
      selectedImage: newImages.length > 0 ? newImages[0] : null,
      status: calculateStatus(newImages.length > 0, hasPrompt, 'setup'),
      summary: {
        ...get().summary,
        input: newImages.length,
      },
    })
  },

  clearUploadedImages: () => {
    const { promptContent } = get()
    set({
      uploadedImages: [],
      filteredImages: [],
      editedImages: [],
      debugImages: [],
      selectedImage: null,
      sessionId: generateSessionId(),
      status: calculateStatus(false, promptContent.trim().length > 0, 'setup'),
      summary: initialState.summary,
    })
  },

  setCurrentTab: (tab: TabType) => {
    const state = get()
    let images: ImageFile[] = []

    switch (tab) {
      case 'selected':
        images = state.uploadedImages
        break
      case 'filtered':
        images = state.filteredImages
        break
      case 'edited':
        images = state.editedImages
        break
      case 'debug':
        images = state.debugImages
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
    const { sessionId, promptContent, uploadedImages, pinnedImages } = get()
    if (!sessionId || !promptContent || uploadedImages.length === 0) return

    set({ status: 'running', logs: [], errorMessage: null })

    try {
      const response = await fetch('/api/pipeline/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId, prompt: promptContent, pinnedImages }),
      })

      if (!response.ok) {
        const fallback = await response.json().catch(() => ({}))
        throw new Error(fallback.error || `Pipeline failed (${response.status})`)
      }

      if (!response.body) {
        throw new Error('Streaming response not supported by this browser')
      }

      const reader = response.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ''
      let summaryFromStream: PipelineState['summary'] | null = null
      let streamError: string | null = null

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let nl: number
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const raw = buffer.slice(0, nl).trim()
          buffer = buffer.slice(nl + 1)
          if (!raw) continue
          try {
            const evt = JSON.parse(raw) as
              | { type: 'log'; line: string }
              | { type: 'summary'; summary: PipelineState['summary'] }
              | { type: 'error'; error: string }
              | { type: 'done' }
            if (evt.type === 'log') {
              get().appendLog(evt.line)
            } else if (evt.type === 'summary') {
              summaryFromStream = evt.summary
            } else if (evt.type === 'error') {
              streamError = evt.error
            }
          } catch {
            // Ignore malformed line
          }
        }
      }

      if (streamError) {
        throw new Error(streamError)
      }

      set({
        status: 'success',
        summary: summaryFromStream ?? get().summary,
      })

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
    const { sessionId } = get()
    if (!sessionId) return

    try {
      const response = await fetch('/api/images/list', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })

      const result = await response.json()

      if (response.ok) {
        const uploadedImages = result.uploaded || []
        const filteredImages = result.filtered || []
        const editedImages = result.edited || []
        const debugImages = result.debug || []

        set({
          uploadedImages: uploadedImages.length > 0 ? uploadedImages : get().uploadedImages,
          filteredImages,
          editedImages,
          debugImages,
          selectedImage: get().selectedImage || (uploadedImages.length > 0 ? uploadedImages[0] : null),
          summary: {
            input: uploadedImages.length || get().uploadedImages.length,
            filtered: filteredImages.length,
            edited: editedImages.length,
            debug: debugImages.length,
            selected: filteredImages.length,
            rejected: (uploadedImages.length || get().uploadedImages.length) - filteredImages.length,
            errors: 0,
          },
        })
      }
    } catch (error) {
      console.error('Failed to refresh previews:', error)
    }
  },

  reset: () => {
    set({ ...initialState, sessionId: generateSessionId() })
  },

  setIsUploading: (value: boolean) => {
    set({ isUploading: value })
  },

  setUploadProgress: (progress) => {
    set({ uploadProgress: progress })
  },

  appendLog: (line: string) => {
    set({ logs: [...get().logs, line] })
  },
}))
