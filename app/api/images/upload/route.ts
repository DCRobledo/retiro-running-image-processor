import { put } from '@vercel/blob'
import { type NextRequest, NextResponse } from 'next/server'
import type { ImageFile } from '@/lib/types'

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

    const uploadedImages: ImageFile[] = []

    for (const file of files) {
      if (!file.type.startsWith('image/')) {
        continue
      }

      const fileName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
      const pathname = `${sessionId}/input/${fileName}`

      const blob = await put(pathname, file, {
        access: 'private',
      })

      uploadedImages.push({
        name: fileName,
        path: blob.pathname,
        size: file.size,
        url: `/api/images/serve?pathname=${encodeURIComponent(blob.pathname)}`,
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
