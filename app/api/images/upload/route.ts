import { put } from '@vercel/blob'
import { type NextRequest, NextResponse } from 'next/server'
import type { ImageFile } from '@/lib/types'
import { dhash64, toHex } from '@/lib/pipeline/dhash'

export async function POST(request: NextRequest) {
  console.log('[Upload] Starting upload request')
  
  try {
    const formData = await request.formData()
    const sessionId = formData.get('sessionId') as string
    const files = formData.getAll('files') as File[]
    const takenAtValues = formData.getAll('takenAt') as string[]

    console.log('[Upload] Session ID:', sessionId)
    console.log('[Upload] Files received:', files.length)

    if (!sessionId) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 })
    }

    if (!files || files.length === 0) {
      return NextResponse.json({ error: 'No files provided' }, { status: 400 })
    }

    // Check if BLOB_READ_WRITE_TOKEN is available
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      console.error('[Upload] BLOB_READ_WRITE_TOKEN is not set')
      return NextResponse.json({ error: 'Blob storage not configured' }, { status: 500 })
    }

    const results = await Promise.all(
      files.map(async (file, i): Promise<ImageFile | null> => {
        const looksLikeImageByExt = /\.(jpe?g|png|gif|webp|bmp|tiff?|heic|heif)$/i.test(file.name)
        if (!file.type.startsWith('image/') && !looksLikeImageByExt) {
          console.log('[Upload] Skipping non-image file:', file.name, 'type=', file.type)
          return null
        }

        const fileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const pathname = `${sessionId}/input/${fileName}`
        const buffer = Buffer.from(await file.arrayBuffer())

        console.log('[Upload] Uploading file:', fileName, 'to path:', pathname)

        const blob = await put(pathname, buffer, {
          access: 'public',
          contentType: file.type || undefined,
        })

        console.log('[Upload] File uploaded successfully:', blob.url)

        // Compute a perceptual hash so the pipeline can dedupe near-duplicate
        // burst frames using the AI score as the tiebreaker. Failures are
        // non-fatal — that image just won't be eligible for clustering.
        let phash: string | null = null
        try {
          phash = toHex(await dhash64(buffer))
        } catch (err) {
          console.warn('[Upload] dhash failed for', fileName, err)
        }

        // Persist takenAt + phash as a sidecar so the download route can group
        // by run-day and the pipeline can dedupe. The sharp-based edit step
        // strips EXIF, so we read takenAt client-side and store it here keyed
        // by sanitized filename.
        const takenAt = takenAtValues[i] ?? ''
        const metaPath = `${sessionId}/meta/${fileName}.json`
        await put(metaPath, JSON.stringify({ takenAt: takenAt || null, phash }), {
          access: 'public',
          contentType: 'application/json',
          allowOverwrite: true,
        })

        return {
          name: fileName,
          path: blob.pathname,
          size: file.size,
          url: blob.url,
        }
      })
    )

    const uploadedImages: ImageFile[] = results.filter((r): r is ImageFile => r !== null)

    console.log('[Upload] All files uploaded:', uploadedImages.length)

    return NextResponse.json({
      success: true,
      images: uploadedImages,
      sessionId,
    })
  } catch (error) {
    console.error('[Upload] Error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Upload failed' },
      { status: 500 }
    )
  }
}
