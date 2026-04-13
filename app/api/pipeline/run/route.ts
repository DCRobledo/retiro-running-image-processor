import { NextRequest, NextResponse } from 'next/server'
import { list, put } from '@vercel/blob'
import { filterPhotos, type ImageInput } from '@/lib/pipeline/filter-photos'
import { editPhotos, type ImageToEdit } from '@/lib/pipeline/edit-photos'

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

export const maxDuration = 300 // 5 minutes for processing

export async function POST(request: NextRequest) {
  const logs: string[] = []
  
  const log = (message: string) => {
    logs.push(message)
    console.log(message)
  }
  
  try {
    const body = await request.json()
    const { sessionId, prompt } = body

    if (!sessionId || !prompt) {
      return NextResponse.json(
        { error: 'Session ID and prompt are required' },
        { status: 400 }
      )
    }

    log('[INFO] Starting pipeline...')
    log(`[INFO] Session: ${sessionId}`)
    log(`[INFO] Prompt: ${prompt.substring(0, 100)}...`)

    // Step 1: Get input images from Blob storage
    log('[INFO] Fetching input images from storage...')
    const prefix = `${sessionId}/input/`
    const { blobs } = await list({ prefix })
    
    const inputImages: ImageInput[] = blobs
      .filter((blob) => {
        const ext = blob.pathname.substring(blob.pathname.lastIndexOf('.')).toLowerCase()
        return IMAGE_EXTENSIONS.includes(ext)
      })
      .map((blob) => ({
        url: blob.url,
        filename: blob.pathname.split('/').pop() || 'image.jpg',
        pathname: blob.pathname,
      }))

    if (inputImages.length === 0) {
      return NextResponse.json({
        success: false,
        logs: ['[ERROR] No images found in input folder'],
        error: 'No images to process',
      } as PipelineResult)
    }

    log(`[INFO] Found ${inputImages.length} input images`)

    // Step 2: Filter photos using AI
    log('[INFO] Starting AI-powered filtering...')
    
    const filterResult = await filterPhotos(
      inputImages,
      prompt,
      70, // minScore
      (message) => log(`[FILTER] ${message}`)
    )

    log(`[INFO] Filtering complete: ${filterResult.selected} selected, ${filterResult.rejected} rejected, ${filterResult.errors} errors`)

    // Get the images that passed the filter
    const selectedImages = filterResult.decisions
      .filter((d) => d.keep && !d.error)
      .map((d) => inputImages.find((img) => img.filename === d.filename))
      .filter((img): img is ImageInput => img !== undefined)

    if (selectedImages.length === 0) {
      log('[WARN] No images passed the filter')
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

    // Upload filtered images to blob (copy from input)
    log('[INFO] Saving filtered images...')
    for (const img of selectedImages) {
      const response = await fetch(img.url)
      const buffer = Buffer.from(await response.arrayBuffer())
      await put(`${sessionId}/filtered/${img.filename}`, buffer, { access: 'public' })
    }
    log(`[INFO] Saved ${selectedImages.length} filtered images`)

    // Step 3: Download and edit the filtered images
    log('[INFO] Starting image editing...')
    
    const imagesToEdit: ImageToEdit[] = []
    for (const img of selectedImages) {
      const response = await fetch(img.url)
      const buffer = Buffer.from(await response.arrayBuffer())
      imagesToEdit.push({ buffer, filename: img.filename })
    }

    const editResult = await editPhotos(
      imagesToEdit,
      true, // createDebug
      (message) => log(`[EDIT] ${message}`)
    )

    log(`[INFO] Editing complete: ${editResult.edited.length} edited, ${editResult.errors} errors`)

    // Step 4: Upload edited and debug images to Blob
    log('[INFO] Uploading results to storage...')
    
    for (const item of editResult.edited) {
      await put(`${sessionId}/edited/${item.filename}`, item.buffer, { access: 'public' })
    }
    
    for (const item of editResult.debug) {
      await put(`${sessionId}/debug/${item.filename}`, item.buffer, { access: 'public' })
    }

    log(`[INFO] Uploaded ${editResult.edited.length} edited and ${editResult.debug.length} debug images`)
    log('[SUCCESS] Pipeline completed successfully!')

    const summary = {
      input: inputImages.length,
      filtered: selectedImages.length,
      edited: editResult.edited.length,
      debug: editResult.debug.length,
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
    log(`[ERROR] Pipeline failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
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
