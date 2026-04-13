import { NextRequest, NextResponse } from 'next/server'
import { list, put } from '@vercel/blob'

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

interface FilterDecision {
  filename: string
  keep: boolean
  promising_score: number
  primary_reason: string
  error?: string
}

interface FilterResponse {
  decisions: FilterDecision[]
  selected: number
  rejected: number
  errors: number
  logs: string[]
}

interface EditedImage {
  filename: string
  data: string // base64 encoded
}

interface EditResponse {
  edited: EditedImage[]
  debug: EditedImage[]
  errors: number
  logs: string[]
}

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

// Get the Python backend URL
// In production, Vercel routes /api/python/* to the Python backend
// The backend receives requests WITHOUT the routePrefix
function getPythonBackendUrl(): string {
  // Use relative URL which works in both dev and prod via Vercel routing
  return '/api/python'
}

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
    
    const inputImages: { url: string; filename: string; pathname: string }[] = []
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

    // Step 2: Call Python backend for filtering
    logs.push('[INFO] Starting filtering pipeline via Python backend...')
    logs.push(`[INFO] Prompt: ${prompt.substring(0, 100)}...`)

    const pythonUrl = getPythonBackendUrl()
    
    const filterResponse = await fetch(`${pythonUrl}/filter`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        images: inputImages.map(img => ({ url: img.url, filename: img.filename })),
        prompt,
        min_score: 70,
      }),
    })

    if (!filterResponse.ok) {
      const errorText = await filterResponse.text()
      throw new Error(`Filter API failed: ${filterResponse.status} - ${errorText}`)
    }

    const filterResult: FilterResponse = await filterResponse.json()
    
    // Add filter logs
    for (const log of filterResult.logs) {
      logs.push(`[FILTER] ${log}`)
    }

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

    // Step 3: Call Python backend for editing
    logs.push('[INFO] Starting editing pipeline via Python backend...')

    const editResponse = await fetch(`${pythonUrl}/edit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        images: selectedImages.map(img => ({ url: img.url, filename: img.filename })),
        create_debug: true,
      }),
    })

    if (!editResponse.ok) {
      const errorText = await editResponse.text()
      throw new Error(`Edit API failed: ${editResponse.status} - ${errorText}`)
    }

    const editResult: EditResponse = await editResponse.json()

    // Add edit logs
    for (const log of editResult.logs) {
      logs.push(`[EDIT] ${log}`)
    }

    logs.push('[INFO] Editing complete.')

    // Step 4: Upload edited and debug images to Blob
    logs.push('[INFO] Uploading results to storage...')

    let uploadedEdited = 0
    let uploadedDebug = 0

    for (const edited of editResult.edited) {
      const editedPath = `${sessionId}/edited/${edited.filename}`
      const buffer = Buffer.from(edited.data, 'base64')
      await put(editedPath, buffer, { access: 'public' })
      uploadedEdited++
    }

    for (const debug of editResult.debug) {
      const debugPath = `${sessionId}/debug/${debug.filename}`
      const buffer = Buffer.from(debug.data, 'base64')
      await put(debugPath, buffer, { access: 'public' })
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
