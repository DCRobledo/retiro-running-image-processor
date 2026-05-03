import { NextRequest, NextResponse } from 'next/server'
import { list, put } from '@vercel/blob'
import { filterPhotos, type ImageInput } from '@/lib/pipeline/filter-photos'
import { editPhotos, type ImageToEdit } from '@/lib/pipeline/edit-photos'
import { clusterAndMarkDuplicates, type ImageMeta } from '@/lib/pipeline/dedupe'
import { fromHex } from '@/lib/pipeline/dhash'

interface PipelineResult {
  success: boolean
  logs: string[]
  summary?: {
    input: number
    filtered: number
    edited: number
    debug: number
    selected: number
    rejected: number
    errors: number
  }
  error?: string
}

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

export const maxDuration = 300 // 5 minutes for long pipelines

export async function POST(request: NextRequest) {
  const logs: string[] = []

  try {
    const body = await request.json()
    const { sessionId, prompt, pinnedImages = [] } = body

    if (!sessionId || !prompt) {
      return NextResponse.json(
        { error: 'Session ID and prompt are required' },
        { status: 400 }
      )
    }

    const pinnedSet = new Set<string>(pinnedImages as string[])

    // Step 1: Get input images from Blob storage
    logs.push('[INFO] Fetching input images from storage...')
    
    const prefix = `${sessionId}/input/`
    const { blobs } = await list({ prefix })
    
    const inputImages: ImageInput[] = []
    for (const blob of blobs) {
      const ext = blob.pathname.substring(blob.pathname.lastIndexOf('.')).toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(ext)) continue
      
      const filename = blob.pathname.split('/').pop() || 'image'
      inputImages.push({
        url: blob.url,
        filename,
        pathname: blob.pathname,
      })
    }

    logs.push(`[INFO] Found ${inputImages.length} input images`)

    if (inputImages.length === 0) {
      return NextResponse.json({
        success: false,
        logs: [...logs, '[ERROR] No images found in input folder'],
        error: 'No images to process',
      } as PipelineResult)
    }

    // Step 2: Run AI-powered filtering (skip pinned images)
    const imagesToFilter = inputImages.filter((img) => !pinnedSet.has(img.filename))
    const pinnedImageFiles = inputImages.filter((img) => pinnedSet.has(img.filename))

    if (pinnedImageFiles.length > 0) {
      logs.push(`[INFO] Bypassing filter for ${pinnedImageFiles.length} pinned image(s): ${pinnedImageFiles.map((i) => i.filename).join(', ')}`)
    }

    logs.push('[INFO] Starting filtering pipeline...')
    logs.push(`[INFO] Prompt: ${prompt.substring(0, 100)}...`)

    const filterResult = await filterPhotos(
      imagesToFilter,
      prompt,
      70,
      (message) => logs.push(`[FILTER] ${message}`)
    )

    logs.push('[INFO] Filtering complete.')
    logs.push(`[INFO] Selected: ${filterResult.selected}, Rejected: ${filterResult.rejected}, Errors: ${filterResult.errors}`)

    // Near-duplicate detection: cluster kept images by perceptual hash and
    // demote losers to keep=false so only the highest-scored frame in each
    // burst makes it into filtered/ and edited/.
    const metaPrefix = `${sessionId}/meta/`
    const { blobs: metaBlobs } = await list({ prefix: metaPrefix })
    const metaByFilename = new Map<string, ImageMeta>()
    await Promise.all(
      metaBlobs.map(async (meta) => {
        if (!meta.pathname.endsWith('.json')) return
        const filename = meta.pathname.substring(metaPrefix.length).replace(/\.json$/, '')
        try {
          const res = await fetch(meta.url)
          if (!res.ok) return
          const data = (await res.json()) as { takenAt?: string | null; phash?: string | null }
          const d = data.takenAt ? new Date(data.takenAt) : null
          const takenAt = d && !isNaN(d.getTime()) ? d : null
          const phash = data.phash ? fromHex(data.phash) : null
          metaByFilename.set(filename, { takenAt, phash })
        } catch {
          // ignore — image just won't participate in clustering
        }
      })
    )

    const dedupResult = clusterAndMarkDuplicates(
      filterResult.decisions,
      metaByFilename,
      pinnedSet
    )
    filterResult.decisions = dedupResult.decisions
    if (dedupResult.duplicatesDropped > 0) {
      logs.push(`[INFO] Dedup: dropped ${dedupResult.duplicatesDropped} near-duplicate(s)`)
    }

    // Merge pinned images with AI-selected images (deduplicated)
    const aiSelectedImages = filterResult.decisions
      .filter((d) => d.keep && !d.error)
      .map((d) => inputImages.find((img) => img.filename === d.filename)!)
      .filter(Boolean)

    const selectedFilenames = new Set(aiSelectedImages.map((i) => i.filename))
    const extraPinned = pinnedImageFiles.filter((img) => !selectedFilenames.has(img.filename))
    const selectedImages = [...aiSelectedImages, ...extraPinned]

    if (selectedImages.length === 0) {
      logs.push('[WARN] No images passed the filter')
      return NextResponse.json({
        success: true,
        logs,
        summary: {
          input: inputImages.length,
          filtered: 0,
          edited: 0,
          debug: 0,
          selected: 0,
          rejected: filterResult.rejected,
          errors: filterResult.errors,
        },
      } as PipelineResult)
    }

    // Upload filtered images to blob (copy from input to filtered)
    logs.push('[INFO] Copying filtered images to storage...')
    for (const img of selectedImages) {
      const response = await fetch(img.url)
      const buffer = Buffer.from(await response.arrayBuffer())
      const filteredPath = `${sessionId}/filtered/${img.filename}`
      await put(filteredPath, buffer, { access: 'public' })
    }
    logs.push(`[INFO] Copied ${selectedImages.length} filtered images`)

    // Step 3: Download filtered images for editing
    logs.push('[INFO] Starting editing pipeline...')
    
    const imagesToEdit: ImageToEdit[] = []
    for (const img of selectedImages) {
      const response = await fetch(img.url)
      const buffer = Buffer.from(await response.arrayBuffer())
      imagesToEdit.push({
        buffer,
        filename: img.filename,
      })
    }

    // Step 4: Run image editing
    const editResult = await editPhotos(
      imagesToEdit,
      true, // Create debug images
      (message) => logs.push(`[EDIT] ${message}`)
    )

    logs.push('[INFO] Editing complete.')

    // Step 5: Upload edited and debug images to Blob
    logs.push('[INFO] Uploading results to storage...')

    let uploadedEdited = 0
    let uploadedDebug = 0

    for (const edited of editResult.edited) {
      const editedPath = `${sessionId}/edited/${edited.filename}`
      await put(editedPath, edited.buffer, { access: 'public' })
      uploadedEdited++
    }

    for (const debug of editResult.debug) {
      const debugPath = `${sessionId}/debug/${debug.filename}`
      await put(debugPath, debug.buffer, { access: 'public' })
      uploadedDebug++
    }

    logs.push(`[INFO] Uploaded ${uploadedEdited} edited, ${uploadedDebug} debug images`)
    logs.push('[SUCCESS] Pipeline completed successfully!')

    const summary = {
      input: inputImages.length,
      filtered: selectedImages.length,
      edited: uploadedEdited,
      debug: uploadedDebug,
      selected: filterResult.selected,
      rejected: filterResult.rejected,
      errors: filterResult.errors + editResult.errors,
    }

    return NextResponse.json({
      success: true,
      logs,
      summary,
    } as PipelineResult)
  } catch (error) {
    logs.push(`[ERROR] ${error instanceof Error ? error.message : 'Pipeline failed'}`)
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Pipeline execution failed',
        logs,
      } as PipelineResult,
      { status: 500 }
    )
  }
}
