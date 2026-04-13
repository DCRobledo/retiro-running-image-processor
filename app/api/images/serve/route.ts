import { get } from '@vercel/blob'
import { type NextRequest, NextResponse } from 'next/server'

const MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const pathname = searchParams.get('pathname')

    if (!pathname) {
      return NextResponse.json({ error: 'pathname is required' }, { status: 400 })
    }

    // Security: Prevent path traversal
    if (pathname.includes('..')) {
      return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
    }

    const result = await get(pathname, {
      access: 'private',
      ifNoneMatch: request.headers.get('if-none-match') ?? undefined,
    })

    if (!result) {
      return NextResponse.json({ error: 'File not found' }, { status: 404 })
    }

    // Handle 304 Not Modified
    if (result.statusCode === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: result.blob.etag,
          'Cache-Control': 'private, no-cache',
        },
      })
    }

    // Get file extension and MIME type
    const ext = pathname.substring(pathname.lastIndexOf('.')).toLowerCase()
    const mimeType = MIME_TYPES[ext] || 'application/octet-stream'

    return new NextResponse(result.stream, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        ETag: result.blob.etag,
        'Cache-Control': 'private, no-cache',
      },
    })
  } catch (error) {
    console.error('Serve error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to serve image' },
      { status: 500 }
    )
  }
}
