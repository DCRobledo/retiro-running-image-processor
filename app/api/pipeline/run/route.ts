import { NextRequest, NextResponse } from 'next/server'
import { list, put } from '@vercel/blob'
import { filterPhotos, type ImageInput } from '@/lib/pipeline/filter-photos'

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
    const { sessionId, prompt } = body

    if (!sessionId || !prompt) {
      return NextResponse.json(
        { error: 'Session ID and prompt are required' },
        { status: 400 }
      )
    }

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

    // Step 2: Run AI-powered filtering
    logs.push('[INFO] Starting filtering pipeline...')
    logs.push(`[INFO] Prompt: ${prompt.substring(0, 100)}...`)

    const filterResult = await filterPhotos(
      inputImages,
      prompt,
      70,
      (message) => logs.push(`[FILTER] ${message}`)
    )

    logs.push('[INFO] Filtering complete.')
    logs.push(`[INFO] Selected: ${filterResult.selected}, Rejected: ${filterResult.rejected}, Errors: ${filterResult.errors}`)

    // Get the images that passed the filter
    const selectedImages = filterResult.decisions
      .filter((d) => d.keep && !d.error)
      .map((d) => inputImages.find((img) => img.filename === d.filename)!)
      .filter(Boolean)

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
    logs.push('[INFO] Starting editing pipeline (Python backend)...')
    
    // Prepare images for Python backend (base64 encoded)
    const imagesToEdit: { filename: string; image_base64: string; create_debug: boolean }[] = []
    for (const img of selectedImages) {
      const response = await fetch(img.url)
      const buffer = Buffer.from(await response.arrayBuffer())
      imagesToEdit.push({
        filename: img.filename,
        image_base64: buffer.toString('base64'),
        create_debug: true,
      })
    }

    // Step 4: Call Python backend for editing
    // In development, the backend runs at /api/python/edit
    // In production with Services, it's routed via vercel.json
    const backendUrl = process.env.VERCEL_URL 
      ? `https://${process.env.VERCEL_URL}/api/python/edit`
      : '/api/python/edit'
    
    logs.push(`[INFO] Calling Python backend with ${imagesToEdit.length} images...`)
    
    const editResponse = await fetch(backendUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ images: imagesToEdit }),
    })

    if (!editResponse.ok) {
      const errorText = await editResponse.text()
      throw new Error(`Python backend error: ${editResponse.status} - ${errorText}`)
    }

    const editResult = await editResponse.json() as {
      results: Array<{
        filename: string
        edited_base64: string
        debug_base64: string | null
        success: boolean
        error: string | null
      }>
      success: boolean
      error: string | null
    }

    if (!editResult.success) {
      throw new Error(`Python backend error: ${editResult.error}`)
    }

    logs.push('[INFO] Editing complete.')

    // Step 5: Upload edited and debug images to Blob
    logs.push('[INFO] Uploading results to storage...')

    let uploadedEdited = 0
    let uploadedDebug = 0
    let editErrors = 0

    for (const result of editResult.results) {
      if (!result.success) {
        logs.push(`[EDIT] [ERROR] ${result.filename}: ${result.error}`)
        editErrors++
        continue
      }

      logs.push(`[EDIT] [OK] ${result.filename}`)

      // Upload edited image
      const editedBuffer = Buffer.from(result.edited_base64, 'base64')
      const editedFilename = result.filename.replace(/\.[^.]+$/, '_edited.jpg')
      const editedPath = `${sessionId}/edited/${editedFilename}`
      await put(editedPath, editedBuffer, { access: 'public' })
      uploadedEdited++

      // Upload debug image if present
      if (result.debug_base64) {
        const debugBuffer = Buffer.from(result.debug_base64, 'base64')
        const debugFilename = result.filename.replace(/\.[^.]+$/, '_debug.jpg')
        const debugPath = `${sessionId}/debug/${debugFilename}`
        await put(debugPath, debugBuffer, { access: 'public' })
        uploadedDebug++
      }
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
      errors: filterResult.errors + editErrors,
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
