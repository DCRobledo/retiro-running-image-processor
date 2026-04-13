import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs/promises'
import path from 'path'

const MIME_TYPES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const imagePath = searchParams.get('path')

    if (!imagePath) {
      return NextResponse.json({ error: 'Path is required' }, { status: 400 })
    }

    // Security: Prevent path traversal
    const normalizedPath = path.normalize(imagePath)
    if (normalizedPath.includes('..')) {
      return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
    }

    // Check if file exists
    try {
      await fs.access(normalizedPath)
    } catch {
      return NextResponse.json({ error: 'File not found' }, { status: 404 })
    }

    // Get file extension and MIME type
    const ext = path.extname(normalizedPath).toLowerCase()
    const mimeType = MIME_TYPES[ext]

    if (!mimeType) {
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 })
    }

    // Read and return the file
    const fileBuffer = await fs.readFile(normalizedPath)

    return new NextResponse(fileBuffer, {
      status: 200,
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'public, max-age=3600',
      },
    })
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to serve image' },
      { status: 500 }
    )
  }
}
