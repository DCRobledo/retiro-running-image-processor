import { list } from '@vercel/blob'
import { type NextRequest, NextResponse } from 'next/server'
import JSZip from 'jszip'
import { getRunFolderName, UNKNOWN_DATE_FOLDER } from '@/lib/run-day'

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const sessionId = searchParams.get('sessionId')
    const folder = searchParams.get('folder') || 'edited'

    if (!sessionId) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 })
    }

    // Security: Prevent path traversal
    if (sessionId.includes('..') || folder.includes('..')) {
      return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
    }

    const prefix = `${sessionId}/${folder}/`
    const { blobs } = await list({ prefix })

    const imageBlobs = blobs.filter((blob) => {
      const ext = blob.pathname.substring(blob.pathname.lastIndexOf('.')).toLowerCase()
      return IMAGE_EXTENSIONS.includes(ext)
    })

    if (imageBlobs.length === 0) {
      return NextResponse.json({ error: 'No images to download' }, { status: 404 })
    }

    // Load the takenAt sidecars written at upload time. Keyed by image filename
    // so we can resolve a date even though sharp strips EXIF in the edit step.
    const metaPrefix = `${sessionId}/meta/`
    const { blobs: metaBlobs } = await list({ prefix: metaPrefix })
    const takenAtByFilename = new Map<string, Date | null>()
    await Promise.all(
      metaBlobs.map(async (meta) => {
        if (!meta.pathname.endsWith('.json')) return
        const filename = meta.pathname
          .substring(metaPrefix.length)
          .replace(/\.json$/, '')
        try {
          const res = await fetch(meta.url)
          if (!res.ok) return
          const { takenAt } = (await res.json()) as { takenAt: string | null }
          if (takenAt) {
            const d = new Date(takenAt)
            takenAtByFilename.set(filename, isNaN(d.getTime()) ? null : d)
          } else {
            takenAtByFilename.set(filename, null)
          }
        } catch {
          takenAtByFilename.set(filename, null)
        }
      })
    )

    const zip = new JSZip()

    for (const blob of imageBlobs) {
      const response = await fetch(blob.url)
      if (!response.ok) continue
      const arrayBuffer = await response.arrayBuffer()
      const fileName = blob.pathname.split('/').pop() || 'image'

      const takenAt = takenAtByFilename.get(fileName)
      const subFolder = takenAt ? getRunFolderName(takenAt) : UNKNOWN_DATE_FOLDER
      zip.file(`${subFolder}/${fileName}`, arrayBuffer)
    }

    const zipBuffer = await zip.generateAsync({ type: 'arraybuffer' })

    return new NextResponse(zipBuffer, {
      status: 200,
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="${folder}_images.zip"`,
      },
    })
  } catch (error) {
    console.error('Download error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Download failed' },
      { status: 500 }
    )
  }
}
