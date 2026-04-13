import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs/promises'
import path from 'path'
import archiver from 'archiver'
import { Readable } from 'stream'

const UPLOAD_DIR = path.join(process.cwd(), 'tmp', 'uploads')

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

    const folderPath = path.join(UPLOAD_DIR, sessionId, folder)

    // Check if folder exists
    try {
      await fs.access(folderPath)
    } catch {
      return NextResponse.json({ error: 'Folder not found' }, { status: 404 })
    }

    // Get files in folder
    const files = await fs.readdir(folderPath)
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif']
    const imageFiles = files.filter((f) =>
      imageExtensions.some((ext) => f.toLowerCase().endsWith(ext))
    )

    if (imageFiles.length === 0) {
      return NextResponse.json({ error: 'No images to download' }, { status: 404 })
    }

    // Create a zip archive
    const archive = archiver('zip', { zlib: { level: 5 } })
    const chunks: Buffer[] = []

    archive.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
    })

    // Add files to archive
    for (const file of imageFiles) {
      const filePath = path.join(folderPath, file)
      const fileBuffer = await fs.readFile(filePath)
      archive.append(fileBuffer, { name: file })
    }

    await archive.finalize()

    // Wait for archive to complete
    await new Promise<void>((resolve, reject) => {
      archive.on('end', resolve)
      archive.on('error', reject)
    })

    const zipBuffer = Buffer.concat(chunks)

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
