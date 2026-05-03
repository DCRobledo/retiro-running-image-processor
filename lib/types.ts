export interface ImageFile {
  name: string
  path: string
  size: number
  width?: number
  height?: number
  url?: string
}

export type PipelineStatus = 'setup' | 'prompt-required' | 'ready' | 'running' | 'success' | 'error'

export type TabType = 'selected' | 'filtered' | 'edited' | 'debug'

export interface PipelineState {
  status: PipelineStatus
  sessionId: string | null
  promptFile: File | null
  promptContent: string
  isDefaultPrompt: boolean
  uploadedImages: ImageFile[]
  filteredImages: ImageFile[]
  editedImages: ImageFile[]
  debugImages: ImageFile[]
  currentTab: TabType
  selectedImage: ImageFile | null
  summary: {
    input: number
    filtered: number
    edited: number
    debug: number
    selected: number
    rejected: number
    errors: number
  }
  pinnedImages: string[]
  errorMessage: string | null
  logs: string[]
  isUploading: boolean
  uploadProgress: { current: number; total: number } | null
}

export interface PipelineActions {
  setSessionId: (id: string) => void
  loadDefaultPrompt: () => Promise<void>
  setPromptFile: (file: File) => void
  clearPromptFile: () => void
  addUploadedImages: (images: ImageFile[]) => void
  clearUploadedImages: () => void
  togglePinnedImage: (filename: string) => void
  setCurrentTab: (tab: TabType) => void
  setSelectedImage: (image: ImageFile | null) => void
  runPipeline: () => Promise<void>
  refreshPreviews: () => Promise<void>
  reset: () => void
  setIsUploading: (value: boolean) => void
  setUploadProgress: (progress: { current: number; total: number } | null) => void
  appendLog: (line: string) => void
}
