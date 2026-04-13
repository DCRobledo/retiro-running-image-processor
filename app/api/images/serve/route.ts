import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs/promises'
import path from 'path'

const UPLOAD_DIR = path.join(process.cwd(), 'tmp', 'uploads')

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
    const sessionId = searchParams.get('sessionId')
    const folder = searchParams.get('folder')
    const name = searchParams.get('name')

    if (!sessionId || !folder || !name) {
      return NextResponse.json(
        { error: 'sessionId, folder, and name are required' },
        { status: 400 }
      )
    }

    // Security: Prevent path traversal
    if (sessionId.includes('..') || folder.includes('..') || name.includes('..')) {
      return NextResponse.json({ error: 'Invalid path' }, { status: 400 })
    }

    const filePath = path.join(UPLOAD_DIR, sessionId, folder, name)

    // Check if file exists
    try {
      await fs.access(filePath)
    } catch {
      return NextResponse.json({ error: 'File not found' }, { status: 404 })
    }

    // Get file extension and MIME type
    const ext = path.extname(filePath).toLowerCase()
    const mimeType = MIME_TYPES[ext]

    if (!mimeType) {
      return NextResponse.json({ error: 'Unsupported file type' }, { status: 400 })
    }

    // Read and return the file
    const fileBuffer = await fs.readFile(filePath)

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
