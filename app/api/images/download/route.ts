import { list } from '@vercel/blob'
import { type NextRequest, NextResponse } from 'next/server'
import JSZip from 'jszip'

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

    // Create a zip archive using JSZip
    const zip = new JSZip()

    // Add files to archive by fetching from public URLs
    for (const blob of imageBlobs) {
      const response = await fetch(blob.url)
      if (response.ok) {
        const arrayBuffer = await response.arrayBuffer()
        const fileName = blob.pathname.split('/').pop() || 'image'
        zip.file(fileName, arrayBuffer)
      }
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
