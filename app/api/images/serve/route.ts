import { list } from '@vercel/blob'
import { type NextRequest, NextResponse } from 'next/server'

export async function GET(request: NextRequest) {
  try {
    const pathname = request.nextUrl.searchParams.get('pathname')

    if (!pathname) {
      return NextResponse.json({ error: 'Missing pathname' }, { status: 400 })
    }

    // Security: Prevent path traversal
    if (pathname.includes('..')) {
      return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
    }

    // For public blobs, find the blob and redirect to its URL
    const { blobs } = await list({ prefix: pathname, limit: 1 })
    
    if (blobs.length === 0) {
      return new NextResponse('Not found', { status: 404 })
    }

    // Redirect to the public blob URL
    return NextResponse.redirect(blobs[0].url)
  } catch (error) {
    console.error('Serve error:', error)
    return NextResponse.json({ error: 'Failed to serve file' }, { status: 500 })
  }
}
