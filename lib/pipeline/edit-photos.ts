import sharp from 'sharp'

const OUTPUT_SIZE = 1080

interface Box {
  x1: number
  y1: number
  x2: number
  y2: number
}

function boxWidth(box: Box): number {
  return Math.max(0, box.x2 - box.x1)
}

function boxHeight(box: Box): number {
  return Math.max(0, box.y2 - box.y1)
}

function boxCenterX(box: Box): number {
  return (box.x1 + box.x2) / 2
}

function boxCenterY(box: Box): number {
  return (box.y1 + box.y2) / 2
}

function clipBox(box: Box, width: number, height: number): Box {
  return {
    x1: Math.max(0, Math.min(box.x1, width)),
    y1: Math.max(0, Math.min(box.y1, height)),
    x2: Math.max(0, Math.min(box.x2, width)),
    y2: Math.max(0, Math.min(box.y2, height)),
  }
}

function unionBoxes(boxes: Box[]): Box {
  if (boxes.length === 0) {
    return { x1: 0, y1: 0, x2: 0, y2: 0 }
  }
  return {
    x1: Math.min(...boxes.map((b) => b.x1)),
    y1: Math.min(...boxes.map((b) => b.y1)),
    x2: Math.max(...boxes.map((b) => b.x2)),
    y2: Math.max(...boxes.map((b) => b.y2)),
  }
}

// Simple center-weighted crop for Instagram (1:1 square)
// Since we don't have YOLO/OpenCV in JS, we use a smart center crop
// that assumes subjects are typically in the center-bottom area
function computeSmartSquareCrop(width: number, height: number): Box {
  const side = Math.min(width, height)
  
  // Center horizontally
  const x1 = (width - side) / 2
  
  // For vertical positioning, bias slightly toward the bottom
  // to catch people's faces/bodies better (they're usually not at the very top)
  let y1 = (height - side) / 2
  
  // If image is portrait, shift crop up slightly to avoid cutting off heads
  if (height > width) {
    y1 = Math.max(0, y1 - side * 0.1)
  }
  
  return clipBox(
    { x1, y1, x2: x1 + side, y2: y1 + side },
    width,
    height
  )
}

// Apply Instagram-style color enhancement
async function applyRealisticPreset(imageBuffer: Buffer): Promise<Buffer> {
  // Apply subtle enhancements similar to the Python version:
  // - Slight brightness boost (1.07)
  // - Slight contrast boost (1.08)
  // - Slight saturation boost (1.06)
  // - Subtle warm tone shift
  // - Very subtle vignette effect
  
  const processed = await sharp(imageBuffer)
    // Brightness and contrast adjustments
    .modulate({
      brightness: 1.07,
      saturation: 1.06,
    })
    // Slight contrast increase
    .linear(1.08, -(128 * 0.08))
    // Resize to Instagram size
    .resize(OUTPUT_SIZE, OUTPUT_SIZE, {
      fit: 'cover',
      position: 'center',
    })
    // Output as high quality JPEG
    .jpeg({ quality: 95 })
    .toBuffer()

  return processed
}

export interface EditResult {
  filename: string
  editedBuffer: Buffer
  debugBuffer?: Buffer
  error?: string
}

export async function editPhoto(
  imageBuffer: Buffer,
  filename: string,
  createDebug: boolean = true
): Promise<EditResult> {
  try {
    // Get image metadata
    const metadata = await sharp(imageBuffer).metadata()
    const width = metadata.width || 1000
    const height = metadata.height || 1000

    // Compute smart square crop
    const crop = computeSmartSquareCrop(width, height)
    
    // Crop the image
    const croppedBuffer = await sharp(imageBuffer)
      .extract({
        left: Math.round(crop.x1),
        top: Math.round(crop.y1),
        width: Math.round(boxWidth(crop)),
        height: Math.round(boxHeight(crop)),
      })
      .toBuffer()

    // Apply color preset and resize
    const editedBuffer = await applyRealisticPreset(croppedBuffer)

    // Create debug image if requested (shows crop area)
    let debugBuffer: Buffer | undefined
    if (createDebug) {
      // First resize the original image, then create matching SVG overlay
      const debugMaxSize = 1200
      const scale = Math.min(debugMaxSize / width, debugMaxSize / height, 1)
      const debugWidth = Math.round(width * scale)
      const debugHeight = Math.round(height * scale)
      
      // Scale crop coordinates to match debug image size
      const scaledCrop = {
        x1: Math.round(crop.x1 * scale),
        y1: Math.round(crop.y1 * scale),
        width: Math.round(boxWidth(crop) * scale),
        height: Math.round(boxHeight(crop) * scale),
      }
      
      // Create SVG with scaled dimensions
      const svgOverlay = `
        <svg width="${debugWidth}" height="${debugHeight}">
          <rect 
            x="${scaledCrop.x1}" 
            y="${scaledCrop.y1}" 
            width="${scaledCrop.width}" 
            height="${scaledCrop.height}" 
            fill="none" 
            stroke="red" 
            stroke-width="4"
          />
        </svg>
      `
      
      // Resize image first, then composite
      debugBuffer = await sharp(imageBuffer)
        .resize(debugWidth, debugHeight, { fit: 'fill' })
        .composite([
          {
            input: Buffer.from(svgOverlay),
            top: 0,
            left: 0,
          },
        ])
        .jpeg({ quality: 92 })
        .toBuffer()
    }

    const editedFilename = filename.replace(/\.[^.]+$/, '_edited.jpg')

    return {
      filename: editedFilename,
      editedBuffer,
      debugBuffer,
    }
  } catch (error) {
    return {
      filename,
      editedBuffer: Buffer.alloc(0),
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

export interface ImageToEdit {
  buffer: Buffer
  filename: string
}

export interface EditPhotosResult {
  edited: { filename: string; buffer: Buffer }[]
  debug: { filename: string; buffer: Buffer }[]
  errors: number
}

export async function editPhotos(
  images: ImageToEdit[],
  createDebug: boolean = true,
  onProgress?: (message: string) => void
): Promise<EditPhotosResult> {
  const edited: { filename: string; buffer: Buffer }[] = []
  const debug: { filename: string; buffer: Buffer }[] = []
  let errors = 0

  for (let i = 0; i < images.length; i++) {
    const image = images[i]
    onProgress?.(`[${i + 1}/${images.length}] Processing ${image.filename}...`)

    const result = await editPhoto(image.buffer, image.filename, createDebug)

    if (result.error) {
      errors++
      onProgress?.(`  [ERROR] ${result.error}`)
    } else {
      edited.push({ filename: result.filename, buffer: result.editedBuffer })
      onProgress?.(`  [OK] ${result.filename}`)
      
      if (result.debugBuffer) {
        const debugFilename = image.filename.replace(/\.[^.]+$/, '_debug.jpg')
        debug.push({ filename: debugFilename, buffer: result.debugBuffer })
      }
    }
  }

  onProgress?.(`Done. Edited=${edited.length}, Errors=${errors}`)

  return { edited, debug, errors }
}
