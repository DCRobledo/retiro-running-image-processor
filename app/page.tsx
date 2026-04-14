'use client'

import { Sidebar } from '@/components/pipeline/sidebar'
import { ImageList } from '@/components/pipeline/image-list'
import { ImagePreview } from '@/components/pipeline/image-preview'
import { WorkspacePanel } from '@/components/pipeline/workspace-panel'
import { PipelineResultModal } from '@/components/pipeline/pipeline-result-modal'

export default function Home() {
  return (
    <div className="flex h-screen w-full overflow-hidden bg-background">
      <Sidebar />
      <ImageList />
      <ImagePreview />
      <WorkspacePanel />
      <PipelineResultModal />
    </div>
  )
}
