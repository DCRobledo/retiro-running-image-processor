import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs/promises'
import path from 'path'
import type { ImageFile } from '@/lib/types'

const UPLOAD_DIR = path.join(process.cwd(), 'tmp', 'uploads')
const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

async function getImagesFromFolder(
  sessionId: string,
  folder: string
): Promise<ImageFile[]> {
  const folderPath = path.join(UPLOAD_DIR, sessionId, folder)

  try {
    await fs.access(folderPath)
    const files = await fs.readdir(folderPath)

    const images: ImageFile[] = []

    for (const file of files) {
      const ext = path.extname(file).toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(ext)) continue

      const filePath = path.join(folderPath, file)
      const stats = await fs.stat(filePath)

      images.push({
        name: file,
        path: filePath,
        size: stats.size,
        url: `/api/images/serve?sessionId=${sessionId}&folder=${folder}&name=${encodeURIComponent(file)}`,
      })
    }

    return images.sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { sessionId } = body

    if (!sessionId) {
      return NextResponse.json({ error: 'Session ID is required' }, { status: 400 })
    }

    const [uploaded, filtered, edited, debug] = await Promise.all([
      getImagesFromFolder(sessionId, 'input'),
      getImagesFromFolder(sessionId, 'filtered'),
      getImagesFromFolder(sessionId, 'edited'),
      getImagesFromFolder(sessionId, 'debug'),
    ])

    return NextResponse.json({
      uploaded,
      filtered,
      edited,
      debug,
    })
  } catch (error) {
    console.error('List images error:', error)
    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Failed to list images' },
      { status: 500 }
    )
  }
}
