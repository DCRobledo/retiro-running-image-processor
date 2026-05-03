import { NextRequest, NextResponse } from 'next/server'
import { list, put } from '@vercel/blob'
import { filterPhotos, type ImageInput } from '@/lib/pipeline/filter-photos'
import { editPhotos, type ImageToEdit } from '@/lib/pipeline/edit-photos'
import { clusterAndMarkDuplicates, type ImageMeta } from '@/lib/pipeline/dedupe'
import { fromHex } from '@/lib/pipeline/dhash'

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

export const maxDuration = 300

type WriteEvent = (event: Record<string, unknown>) => void

interface RunArgs {
  sessionId: string
  prompt: string
  pinnedSet: Set<string>
  log: (line: string) => void
  write: WriteEvent
}

async function runPipelineStreaming({ sessionId, prompt, pinnedSet, log, write }: RunArgs) {
  log('[INFO] Fetching input images from storage...')

  const prefix = `${sessionId}/input/`
  const { blobs } = await list({ prefix })

  const inputImages: ImageInput[] = []
  for (const blob of blobs) {
    const ext = blob.pathname.substring(blob.pathname.lastIndexOf('.')).toLowerCase()
    if (!IMAGE_EXTENSIONS.includes(ext)) continue
    const filename = blob.pathname.split('/').pop() || 'image'
    inputImages.push({ url: blob.url, filename, pathname: blob.pathname })
  }

  log(`[INFO] Found ${inputImages.length} input images`)

  if (inputImages.length === 0) {
    log('[ERROR] No images found in input folder')
    write({
      type: 'summary',
      summary: { input: 0, filtered: 0, edited: 0, debug: 0, selected: 0, rejected: 0, errors: 0 },
    })
    return
  }

  const imagesToFilter = inputImages.filter((img) => !pinnedSet.has(img.filename))
  const pinnedImageFiles = inputImages.filter((img) => pinnedSet.has(img.filename))

  if (pinnedImageFiles.length > 0) {
    log(
      `[INFO] Bypassing filter for ${pinnedImageFiles.length} pinned image(s): ${pinnedImageFiles
        .map((i) => i.filename)
        .join(', ')}`
    )
  }

  log('[INFO] Starting filtering pipeline...')
  log(`[INFO] Prompt: ${prompt.substring(0, 100)}...`)

  const filterResult = await filterPhotos(imagesToFilter, prompt, 70, (message) =>
    log(`[FILTER] ${message}`)
  )

  log('[INFO] Filtering complete.')
  log(
    `[INFO] Selected: ${filterResult.selected}, Rejected: ${filterResult.rejected}, Errors: ${filterResult.errors}`
  )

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
        // ignore
      }
    })
  )

  const dedupResult = clusterAndMarkDuplicates(filterResult.decisions, metaByFilename, pinnedSet)
  filterResult.decisions = dedupResult.decisions
  if (dedupResult.duplicatesDropped > 0) {
    log(`[INFO] Dedup: dropped ${dedupResult.duplicatesDropped} near-duplicate(s)`)
  }

  const aiSelectedImages = filterResult.decisions
    .filter((d) => d.keep && !d.error)
    .map((d) => inputImages.find((img) => img.filename === d.filename)!)
    .filter(Boolean)

  const selectedFilenames = new Set(aiSelectedImages.map((i) => i.filename))
  const extraPinned = pinnedImageFiles.filter((img) => !selectedFilenames.has(img.filename))
  const selectedImages = [...aiSelectedImages, ...extraPinned]

  if (selectedImages.length === 0) {
    log('[WARN] No images passed the filter')
    write({
      type: 'summary',
      summary: {
        input: inputImages.length,
        filtered: 0,
        edited: 0,
        debug: 0,
        selected: 0,
        rejected: filterResult.rejected,
        errors: filterResult.errors,
      },
    })
    return
  }

  log('[INFO] Copying filtered images to storage...')
  for (const img of selectedImages) {
    const response = await fetch(img.url)
    const buffer = Buffer.from(await response.arrayBuffer())
    const filteredPath = `${sessionId}/filtered/${img.filename}`
    await put(filteredPath, buffer, { access: 'public' })
  }
  log(`[INFO] Copied ${selectedImages.length} filtered images`)

  log('[INFO] Starting editing pipeline...')

  const imagesToEdit: ImageToEdit[] = []
  for (const img of selectedImages) {
    const response = await fetch(img.url)
    const buffer = Buffer.from(await response.arrayBuffer())
    imagesToEdit.push({ buffer, filename: img.filename })
  }

  const editResult = await editPhotos(imagesToEdit, true, (message) => log(`[EDIT] ${message}`))

  log('[INFO] Editing complete.')
  log('[INFO] Uploading results to storage...')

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

  log(`[INFO] Uploaded ${uploadedEdited} edited, ${uploadedDebug} debug images`)
  log('[SUCCESS] Pipeline completed successfully!')

  write({
    type: 'summary',
    summary: {
      input: inputImages.length,
      filtered: selectedImages.length,
      edited: uploadedEdited,
      debug: uploadedDebug,
      selected: filterResult.selected,
      rejected: filterResult.rejected,
      errors: filterResult.errors + editResult.errors,
    },
  })
}

export async function POST(request: NextRequest) {
  let body: { sessionId?: string; prompt?: string; pinnedImages?: string[] }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const { sessionId, prompt, pinnedImages = [] } = body

  if (!sessionId || !prompt) {
    return NextResponse.json(
      { error: 'Session ID and prompt are required' },
      { status: 400 }
    )
  }

  const pinnedSet = new Set<string>(pinnedImages)

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder()
      let closed = false
      const write: WriteEvent = (event) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + '\n'))
        } catch {
          // controller closed underneath us
        }
      }
      const log = (line: string) => write({ type: 'log', line })

      runPipelineStreaming({ sessionId, prompt, pinnedSet, log, write })
        .catch((err) => {
          const message = err instanceof Error ? err.message : 'Pipeline execution failed'
          write({ type: 'log', line: `[ERROR] ${message}` })
          write({ type: 'error', error: message })
        })
        .finally(() => {
          write({ type: 'done' })
          closed = true
          try {
            controller.close()
          } catch {
            // already closed
          }
        })
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'X-Accel-Buffering': 'no',
    },
  })
}
