'use client'

import { Sidebar } from '@/components/pipeline/sidebar'
import { ImageList } from '@/components/pipeline/image-list'
import { ImagePreview } from '@/components/pipeline/image-preview'
import { WorkspacePanel } from '@/components/pipeline/workspace-panel'
import { PipelineResultModal } from '@/components/pipeline/pipeline-result-modal'
import { UploadingOverlay } from '@/components/pipeline/uploading-overlay'
import { LogsViewer } from '@/components/pipeline/logs-viewer'

export default function Home() {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      <Sidebar />
      <div className="flex flex-1 min-w-0 flex-col">
        <div className="flex flex-1 min-h-0">
          <ImageList />
          <ImagePreview />
        </div>
        <div className="border-t border-border bg-card">
          <LogsViewer />
        </div>
      </div>
      <WorkspacePanel />
      <PipelineResultModal />
      <UploadingOverlay />
    </div>
  )
}
