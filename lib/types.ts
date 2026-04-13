export interface ImageFile {
  name: string
  path: string
  size: number
  width?: number
  height?: number
  url?: string
}

export type PipelineStatus = 'setup' | 'prompt-required' | 'ready' | 'running' | 'success' | 'error'

export type TabType = 'selected' | 'filtered' | 'edited'

export interface PipelineState {
  status: PipelineStatus
  workingFolder: string | null
  promptFile: string | null
  selectedImages: ImageFile[]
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
  errorMessage: string | null
  logs: string[]
}

export interface PipelineActions {
  setWorkingFolder: (folder: string) => void
  setPromptFile: (file: string) => void
  setCurrentTab: (tab: TabType) => void
  setSelectedImage: (image: ImageFile | null) => void
  runPipeline: () => Promise<void>
  refreshPreviews: () => Promise<void>
  reset: () => void
}
