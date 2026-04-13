import { list } from '@vercel/blob'
import { type NextRequest, NextResponse } from 'next/server'
import type { ImageFile } from '@/lib/types'

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

async function getImagesFromFolder(
  sessionId: string,
  folder: string
): Promise<ImageFile[]> {
  const prefix = `${sessionId}/${folder}/`

  try {
    const { blobs } = await list({ prefix })

    const images: ImageFile[] = []

    for (const blob of blobs) {
      const ext = blob.pathname.substring(blob.pathname.lastIndexOf('.')).toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(ext)) continue

      const name = blob.pathname.split('/').pop() || 'unknown'

      images.push({
        name,
        path: blob.pathname,
        size: blob.size,
        url: `/api/images/serve?pathname=${encodeURIComponent(blob.pathname)}`,
      })
    }

    return images.sort((a, b) => a.name.localeCompare(b.name))
  } catch (error) {
    console.error(`Error listing ${folder}:`, error)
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
