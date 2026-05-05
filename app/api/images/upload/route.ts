import { type NextRequest, NextResponse } from 'next/server'
import type { ImageFile } from '@/lib/types'
import { writeBlob } from '@/lib/storage'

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

    const results = await Promise.all(
      files.map(async (file, i): Promise<ImageFile | null> => {
        const looksLikeImageByExt = /\.(jpe?g|png|gif|webp|bmp|tiff?|heic|heif)$/i.test(file.name)
        if (!file.type.startsWith('image/') && !looksLikeImageByExt) {
          console.log('[Upload] Skipping non-image file:', file.name, 'type=', file.type)
          return null
        }

        const fileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
        const pathname = `${sessionId}/input/${fileName}`

        console.log('[Upload] Uploading file:', fileName, 'to path:', pathname)

        const buffer = Buffer.from(await file.arrayBuffer())
        const stored = await writeBlob(pathname, buffer)

        console.log('[Upload] File uploaded successfully:', stored.url)

        // Persist takenAt as a sidecar so the download route can group by
        // run-day. The sharp-based edit pipeline strips EXIF, so we read it
        // client-side and store it here keyed by sanitized filename.
        const takenAt = takenAtValues[i] ?? ''
        const metaPath = `${sessionId}/meta/${fileName}.json`
        await writeBlob(metaPath, JSON.stringify({ takenAt: takenAt || null }))

        return {
          name: fileName,
          path: stored.pathname,
          size: file.size,
          url: stored.url,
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
