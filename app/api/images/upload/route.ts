import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs/promises'
import path from 'path'
import type { ImageFile } from '@/lib/types'

const UPLOAD_DIR = path.join(process.cwd(), 'tmp', 'uploads')

async function ensureDir(dir: string) {
  try {
    await fs.access(dir)
  } catch {
    await fs.mkdir(dir, { recursive: true })
  }
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData()
    const sessionId = formData.get('sessionId') as string
    const files = formData.getAll('files') as File[]

    if (!sessionId) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 })
    }

    if (!files || files.length === 0) {
      return NextResponse.json({ error: 'No files provided' }, { status: 400 })
    }

    // Create session directory
    const sessionDir = path.join(UPLOAD_DIR, sessionId, 'input')
    await ensureDir(sessionDir)

    const uploadedImages: ImageFile[] = []

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        continue
      }

      const buffer = Buffer.from(await file.arrayBuffer())
      const fileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const filePath = path.join(sessionDir, fileName)

      await fs.writeFile(filePath, buffer)

      uploadedImages.push({
        name: fileName,
        path: filePath,
        size: file.size,
        url: `/api/images/serve?sessionId=${sessionId}&folder=input&name=${encodeURIComponent(fileName)}`,
      })
    }

    return NextResponse.json({
      success: true,
      images: uploadedImages,
      sessionId,
    })
  } catch (error) {
    console.error('Upload error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Upload failed' },
      { status: 500 }
    )
  }
}
