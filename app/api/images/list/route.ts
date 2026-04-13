import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs/promises'
import path from 'path'

const SUPPORTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp']

interface ImageFile {
  name: string
  path: string
  size: number
  width: number
  height: number
  url: string
}

async function listImagesInFolder(folderPath: string, subfolder: string): Promise<ImageFile[]> {
  const fullPath = path.join(folderPath, subfolder)
  
  try {
    await fs.access(fullPath)
  } catch {
    return []
  }

  try {
    const files = await fs.readdir(fullPath)
    const images: ImageFile[] = []

    for (const file of files) {
      const ext = path.extname(file).toLowerCase()
      if (!SUPPORTED_EXTENSIONS.includes(ext)) continue

      const filePath = path.join(fullPath, file)
      try {
        const stats = await fs.stat(filePath)
        if (stats.isFile()) {
          images.push({
            name: file,
            path: filePath,
            size: stats.size,
            width: 0, // Would need image library to get actual dimensions
            height: 0,
            url: `/api/images/serve?path=${encodeURIComponent(filePath)}`,
          })
        }
      } catch {
        // Skip files we can't stat
      }
    }

    return images.sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

async function listRootImages(folderPath: string): Promise<ImageFile[]> {
  try {
    await fs.access(folderPath)
  } catch {
    return []
  }

  try {
    const files = await fs.readdir(folderPath)
    const images: ImageFile[] = []

    for (const file of files) {
      const ext = path.extname(file).toLowerCase()
      if (!SUPPORTED_EXTENSIONS.includes(ext)) continue

      const filePath = path.join(folderPath, file)
      try {
        const stats = await fs.stat(filePath)
        if (stats.isFile()) {
          images.push({
            name: file,
            path: filePath,
            size: stats.size,
            width: 0,
            height: 0,
            url: `/api/images/serve?path=${encodeURIComponent(filePath)}`,
          })
        }
      } catch {
        // Skip files we can't stat
      }
    }

    return images.sort((a, b) => a.name.localeCompare(b.name))
  } catch {
    return []
  }
}

// Mock image data for demo purposes when no real folder is provided
const mockImages = {
  selected: [
    { name: 'IMG_4527.jpg', path: '/selected/IMG_4527.jpg', size: 2936012, width: 3168, height: 4224, url: '/placeholder.svg?height=600&width=450&query=runners marathon woman boy blue shirt' },
    { name: 'IMG_4532.jpg', path: '/selected/IMG_4532.jpg', size: 2845123, width: 4000, height: 3000, url: '/placeholder.svg?height=450&width=600&query=marathon runner finish line' },
    { name: 'IMG_4545.jpg', path: '/selected/IMG_4545.jpg', size: 3102456, width: 3840, height: 2880, url: '/placeholder.svg?height=450&width=600&query=running race park trees' },
    { name: 'IMG_4558.jpg', path: '/selected/IMG_4558.jpg', size: 2756789, width: 4032, height: 3024, url: '/placeholder.svg?height=450&width=600&query=runners group marathon' },
    { name: 'IMG_4563.jpg', path: '/selected/IMG_4563.jpg', size: 2654321, width: 3648, height: 2736, url: '/placeholder.svg?height=450&width=600&query=marathon finish crowd' },
    { name: 'IMG_4571.jpg', path: '/selected/IMG_4571.jpg', size: 2987654, width: 4000, height: 3000, url: '/placeholder.svg?height=450&width=600&query=runners starting line' },
    { name: 'IMG_4582.jpg', path: '/selected/IMG_4582.jpg', size: 2543210, width: 3456, height: 2592, url: '/placeholder.svg?height=450&width=600&query=marathon water station' },
    { name: 'IMG_4590.jpg', path: '/selected/IMG_4590.jpg', size: 2876543, width: 4032, height: 3024, url: '/placeholder.svg?height=450&width=600&query=runners cheering crowd' },
    { name: 'IMG_4601.jpg', path: '/selected/IMG_4601.jpg', size: 2765432, width: 3840, height: 2880, url: '/placeholder.svg?height=450&width=600&query=marathon medals ceremony' },
    { name: 'IMG_4612.jpg', path: '/selected/IMG_4612.jpg', size: 2654987, width: 4000, height: 3000, url: '/placeholder.svg?height=450&width=600&query=runners stretching warmup' },
    { name: 'IMG_4623.jpg', path: '/selected/IMG_4623.jpg', size: 2543876, width: 3648, height: 2736, url: '/placeholder.svg?height=450&width=600&query=marathon event banner' },
    { name: 'IMG_4634.jpg', path: '/selected/IMG_4634.jpg', size: 2987123, width: 4032, height: 3024, url: '/placeholder.svg?height=450&width=600&query=runners crossing finish' },
  ],
  filtered: [
    { name: 'IMG_4527.jpg', path: '/filtered/IMG_4527.jpg', size: 2936012, width: 3168, height: 4224, url: '/placeholder.svg?height=600&width=450&query=runners marathon woman boy blue shirt' },
    { name: 'IMG_4545.jpg', path: '/filtered/IMG_4545.jpg', size: 3102456, width: 3840, height: 2880, url: '/placeholder.svg?height=450&width=600&query=running race park trees' },
    { name: 'IMG_4571.jpg', path: '/filtered/IMG_4571.jpg', size: 2987654, width: 4000, height: 3000, url: '/placeholder.svg?height=450&width=600&query=runners starting line' },
    { name: 'IMG_4601.jpg', path: '/filtered/IMG_4601.jpg', size: 2765432, width: 3840, height: 2880, url: '/placeholder.svg?height=450&width=600&query=marathon medals ceremony' },
    { name: 'IMG_4634.jpg', path: '/filtered/IMG_4634.jpg', size: 2987123, width: 4032, height: 3024, url: '/placeholder.svg?height=450&width=600&query=runners crossing finish' },
  ],
  edited: [
    { name: 'IMG_4527_edited.jpg', path: '/edited/IMG_4527_edited.jpg', size: 2512345, width: 3168, height: 4224, url: '/placeholder.svg?height=600&width=450&query=runners marathon enhanced colors' },
    { name: 'IMG_4545_edited.jpg', path: '/edited/IMG_4545_edited.jpg', size: 2678901, width: 3840, height: 2880, url: '/placeholder.svg?height=450&width=600&query=running race enhanced' },
    { name: 'IMG_4634_edited.jpg', path: '/edited/IMG_4634_edited.jpg', size: 2543210, width: 4032, height: 3024, url: '/placeholder.svg?height=450&width=600&query=runners finish enhanced' },
  ],
  debug: [
    { name: 'IMG_4527_debug.jpg', path: '/debug/IMG_4527_debug.jpg', size: 1234567, width: 1584, height: 2112, url: '/placeholder.svg?height=300&width=225&query=debug overlay markers' },
    { name: 'IMG_4545_debug.jpg', path: '/debug/IMG_4545_debug.jpg', size: 1345678, width: 1920, height: 1440, url: '/placeholder.svg?height=225&width=300&query=debug grid overlay' },
  ],
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { workingFolder } = body

    if (!workingFolder) {
      return NextResponse.json({ error: 'Working folder is required' }, { status: 400 })
    }

    // Check if the folder exists on the filesystem
    let folderExists = false
    try {
      await fs.access(workingFolder)
      folderExists = true
    } catch {
      folderExists = false
    }

    if (folderExists) {
      // Scan real filesystem
      const [selected, filtered, edited, debug] = await Promise.all([
        listRootImages(workingFolder), // Input images are in the root
        listImagesInFolder(workingFolder, 'filtered'),
        listImagesInFolder(workingFolder, 'edited'),
        listImagesInFolder(workingFolder, 'debug'),
      ])

      return NextResponse.json({
        selected,
        filtered,
        edited,
        debug,
      })
    }

    // Return mock data for demo
    return NextResponse.json(mockImages)
  } catch (error) {
    return NextResponse.json({ error: 'Failed to list images' }, { status: 500 })
  }
}
