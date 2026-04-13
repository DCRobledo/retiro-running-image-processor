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

function clipBox(box: Box, width: number, height: number): Box {
  return {
    x1: Math.max(0, Math.min(box.x1, width)),
    y1: Math.max(0, Math.min(box.y1, height)),
    x2: Math.max(0, Math.min(box.x2, width)),
    y2: Math.max(0, Math.min(box.y2, height)),
  }
}

// Simple center-weighted crop for Instagram (1:1 square)
// Without YOLO/OpenCV, we use a smart center crop that assumes
// subjects are typically in the center area of the image
function computeSmartSquareCrop(width: number, height: number): Box {
  const side = Math.min(width, height)
  
  // Center horizontally
  const x1 = (width - side) / 2
  
  // Center vertically with slight bias toward top to avoid cutting heads
  let y1 = (height - side) / 2
  
  // If image is portrait, shift crop up slightly
  if (height > width) {
    y1 = Math.max(0, y1 - side * 0.05)
  }
  
  return clipBox(
    { x1, y1, x2: x1 + side, y2: y1 + side },
    width,
    height
  )
}

// Apply the exact same color filter as the Python script:
// - Brightness: 1.07
// - Contrast: 1.08
// - Saturation: 1.06
// - Red channel: *= 1.03
// - Blue channel: *= 0.99
// - Vignette: 1.0 - 0.10 * (dist / max_dist) ** 1.8
async function applyRealisticPreset(imageBuffer: Buffer): Promise<Buffer> {
  // Get raw pixel data
  const image = sharp(imageBuffer)
  const metadata = await image.metadata()
  const width = metadata.width || OUTPUT_SIZE
  const height = metadata.height || OUTPUT_SIZE
  
  // Get raw RGB pixels
  const { data, info } = await image
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  
  const pixels = new Uint8Array(data)
  const channels = info.channels // Should be 4 (RGBA)
  
  // Calculate vignette parameters
  const cx = width / 2
  const cy = height / 2
  const maxDist = Math.sqrt(cx * cx + cy * cy)
  
  // Process each pixel
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels
      
      let r = pixels[idx]
      let g = pixels[idx + 1]
      let b = pixels[idx + 2]
      // Alpha at idx + 3
      
      // 1. Apply brightness (1.07)
      r = r * 1.07
      g = g * 1.07
      b = b * 1.07
      
      // 2. Apply contrast (1.08) - using the formula: (value - 128) * contrast + 128
      r = (r - 128) * 1.08 + 128
      g = (g - 128) * 1.08 + 128
      b = (b - 128) * 1.08 + 128
      
      // 3. Apply saturation (1.06)
      // Convert to grayscale, then blend
      const gray = 0.299 * r + 0.587 * g + 0.114 * b
      r = gray + (r - gray) * 1.06
      g = gray + (g - gray) * 1.06
      b = gray + (b - gray) * 1.06
      
      // 4. Apply color temperature shift (warm tone)
      r = r * 1.03  // Red boost
      b = b * 0.99  // Blue reduction
      
      // 5. Apply vignette
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2)
      let vignette = 1.0 - 0.10 * Math.pow(dist / maxDist, 1.8)
      vignette = Math.max(0.90, Math.min(1.0, vignette))
      
      r = r * vignette
      g = g * vignette
      b = b * vignette
      
      // Clamp values to 0-255
      pixels[idx] = Math.max(0, Math.min(255, Math.round(r)))
      pixels[idx + 1] = Math.max(0, Math.min(255, Math.round(g)))
      pixels[idx + 2] = Math.max(0, Math.min(255, Math.round(b)))
    }
  }
  
  // Create output image from processed pixels
  const processed = await sharp(Buffer.from(pixels), {
    raw: {
      width: info.width,
      height: info.height,
      channels: info.channels,
    },
  })
    .resize(OUTPUT_SIZE, OUTPUT_SIZE, {
      fit: 'cover',
      position: 'center',
      kernel: 'lanczos3',
    })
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
      
      // Create SVG with scaled dimensions - red box for crop area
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
