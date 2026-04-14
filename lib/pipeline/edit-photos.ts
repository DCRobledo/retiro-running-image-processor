import sharp from 'sharp'
import * as tf from '@tensorflow/tfjs'
import * as cocoSsd from '@tensorflow-models/coco-ssd'
import * as blazeface from '@tensorflow-models/blazeface'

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

function boxCx(box: Box): number {
  return (box.x1 + box.x2) / 2
}

function boxCy(box: Box): number {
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
    throw new Error('unionBoxes() requires at least one box')
  }

  return {
    x1: Math.min(...boxes.map((b) => b.x1)),
    y1: Math.min(...boxes.map((b) => b.y1)),
    x2: Math.max(...boxes.map((b) => b.x2)),
    y2: Math.max(...boxes.map((b) => b.y2)),
  }
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2 === 0) {
    return (sorted[mid - 1] + sorted[mid]) / 2
  }
  return sorted[mid]
}

function euclideanDistance(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2
  const dy = y1 - y2
  return Math.sqrt(dx * dx + dy * dy)
}

let cocoModelPromise: Promise<cocoSsd.ObjectDetection> | null = null
let blazeFacePromise: Promise<blazeface.BlazeFaceModel> | null = null

async function getCocoModel(): Promise<cocoSsd.ObjectDetection> {
  if (!cocoModelPromise) {
    cocoModelPromise = cocoSsd.load()
  }
  return cocoModelPromise
}

async function getBlazeFaceModel(): Promise<blazeface.BlazeFaceModel> {
  if (!blazeFacePromise) {
    blazeFacePromise = blazeface.load()
  }
  return blazeFacePromise
}

async function imageBufferToTensor(imageBuffer: Buffer, width: number, height: number): Promise<tf.Tensor3D> {
  // Use sharp to decode the image to raw RGB pixels
  const { data } = await sharp(imageBuffer)
    .resize(width, height, { fit: 'fill' })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })
  
  // Create tensor from raw pixel data [height, width, 3]
  const tensor = tf.tensor3d(new Uint8Array(data), [height, width, 3], 'int32')
  return tensor
}

function filterMainGroupPeople(people: Box[], width: number, height: number): Box[] {
  if (people.length === 0) return people

  const areas = people.map((p) => boxWidth(p) * boxHeight(p))
  const centersX = people.map((p) => boxCx(p))
  const centersY = people.map((p) => boxCy(p))

  const medianArea = median(areas)
  const medianCenterX = median(centersX)
  const medianCenterY = median(centersY)

  const filtered: Box[] = []
  const maxCenterDist = width * 0.28

  for (let i = 0; i < people.length; i++) {
    const person = people[i]
    const area = areas[i]
    const dist = euclideanDistance(boxCx(person), boxCy(person), medianCenterX, medianCenterY)

    const touchesLeft = person.x1 < width * 0.03
    const touchesRight = person.x2 > width * 0.97
    const isEdgeBox = touchesLeft || touchesRight

    const tooSmall = area < medianArea * 0.45
    const tooFar = dist > maxCenterDist

    const tooFarLeftOrRight = boxCx(person) < width * 0.12 || boxCx(person) > width * 0.88
    if (tooFarLeftOrRight && area < medianArea * 0.70) {
      continue
    }

    if (isEdgeBox && tooSmall) {
      continue
    }

    if (tooSmall && tooFar) {
      continue
    }

    filtered.push(person)
  }

  if (filtered.length >= Math.max(3, Math.floor(people.length / 2))) {
    return filtered
  }

  return people
}

async function detectPeople(imageBuffer: Buffer, width: number, height: number): Promise<Box[]> {
  const model = await getCocoModel()
  const imageTensor = await imageBufferToTensor(imageBuffer, width, height)

  try {
    const predictions = await model.detect(imageTensor)
    const persons: Box[] = []

    for (const pred of predictions) {
      if (pred.class !== 'person') continue
      if ((pred.score ?? 0) < 0.25) continue

      const [x, y, w, h] = pred.bbox
      persons.push(
        clipBox(
          {
            x1: x,
            y1: y,
            x2: x + w,
            y2: y + h,
          },
          width,
          height,
        ),
      )
    }

    return filterMainGroupPeople(persons, width, height)
  } finally {
    imageTensor.dispose()
  }
}

function faceSupportedByPerson(face: Box, people: Box[]): boolean {
  if (people.length === 0) return false

  for (const p of people) {
    const pw = boxWidth(p)
    const ph = boxHeight(p)

    const expandedX1 = p.x1 - pw * 0.08
    const expandedX2 = p.x2 + pw * 0.08
    const expandedY1 = p.y1 - ph * 0.05
    const expandedY2 = p.y1 + ph * 0.45

    const insideHorizontal = expandedX1 <= boxCx(face) && boxCx(face) <= expandedX2
    const insideVertical = expandedY1 <= boxCy(face) && boxCy(face) <= expandedY2

    if (insideHorizontal && insideVertical) {
      return true
    }
  }

  return false
}

function filterFaces(faces: Box[], people: Box[], width: number, height: number): Box[] {
  if (faces.length === 0) return faces

  const faceAreas = faces.map((f) => boxWidth(f) * boxHeight(f))
  const medianFaceArea = median(faceAreas)

  const supportedFaces: Box[] = []
  const unsupportedFaces: Box[] = []

  for (let i = 0; i < faces.length; i++) {
    const face = faces[i]
    const area = faceAreas[i]

    const isTiny = medianFaceArea > 0 ? area < medianFaceArea * 0.45 : false
    const nearTopEdge = face.y1 < height * 0.15
    const nearSideEdge = face.x1 < width * 0.05 || face.x2 > width * 0.95

    if (faceSupportedByPerson(face, people)) {
      supportedFaces.push(face)
      continue
    }

    if (isTiny && (nearTopEdge || nearSideEdge)) {
      continue
    }

    unsupportedFaces.push(face)
  }

  if (supportedFaces.length > 0) {
    return supportedFaces
  }

  const centersX = faces.map((f) => boxCx(f))
  const centersY = faces.map((f) => boxCy(f))
  const medianCenterX = median(centersX)
  const medianCenterY = median(centersY)
  const maxCenterDist = width * 0.22

  const filtered: Box[] = []

  for (let i = 0; i < faces.length; i++) {
    const face = faces[i]
    const area = faceAreas[i]
    const dist = euclideanDistance(boxCx(face), boxCy(face), medianCenterX, medianCenterY)

    const nearTopEdge = face.y1 < height * 0.15
    const nearSideEdge = face.x1 < width * 0.05 || face.x2 > width * 0.95
    const tooSmall = medianFaceArea > 0 ? area < medianFaceArea * 0.50 : false
    const tooFar = dist > maxCenterDist

    if (nearTopEdge && tooSmall) continue
    if (nearSideEdge && tooSmall) continue
    if (tooSmall && tooFar) continue

    filtered.push(face)
  }

  if (filtered.length > 0) {
    return filtered
  }

  return unsupportedFaces.length > 0 ? unsupportedFaces : faces
}

async function detectFaces(imageBuffer: Buffer, people: Box[], width: number, height: number): Promise<Box[]> {
  const model = await getBlazeFaceModel()
  const imageTensor = await imageBufferToTensor(imageBuffer, width, height)

  try {
    const predictions = await model.estimateFaces(imageTensor, false)

    const rawFaces: Box[] = predictions.map((pred: any) => {
      const [x1, y1] = pred.topLeft as [number, number]
      const [x2, y2] = pred.bottomRight as [number, number]
      return clipBox({ x1, y1, x2, y2 }, width, height)
    })

    return filterFaces(rawFaces, people, width, height)
  } finally {
    imageTensor.dispose()
  }
}

function computeSquareCrop(
  width: number,
  height: number,
  people: Box[],
  faces: Box[],
): Box {
  if (people.length === 0 && faces.length === 0) {
    const side = Math.min(width, height)
    const x1 = (width - side) / 2
    const y1 = (height - side) / 2
    return { x1, y1, x2: x1 + side, y2: y1 + side }
  }

  let baseBoxes: Box[]

  if (faces.length > 0) {
    const faceUnion = unionBoxes(faces)

    const relatedPeople: Box[] = []
    for (const p of people) {
      const overlapsGroupHorizontally = !(
        p.x2 < faceUnion.x1 - width * 0.08 ||
        p.x1 > faceUnion.x2 + width * 0.08
      )
      const overlapsGroupVertically = !(
        p.y2 < faceUnion.y1 - height * 0.10 ||
        p.y1 > faceUnion.y2 + height * 0.35
      )

      if (overlapsGroupHorizontally && overlapsGroupVertically) {
        relatedPeople.push(p)
      }
    }

    baseBoxes = [...faces, ...relatedPeople]
  } else {
    baseBoxes = [...people]
  }

  const groupBox = unionBoxes(baseBoxes)

  let topMargin: number
  let sideMargin: number

  if (faces.length > 0) {
    const faceUnion = unionBoxes(faces)
    topMargin = Math.max(20, boxHeight(faceUnion) * 0.30)
    sideMargin = Math.max(20, boxWidth(faceUnion) * 0.10)
  } else {
    topMargin = Math.max(20, boxHeight(groupBox) * 0.08)
    sideMargin = Math.max(20, boxWidth(groupBox) * 0.08)
  }

  let bottomMargin: number
  if (people.length > 0) {
    const personUnion = unionBoxes(people)
    bottomMargin = Math.max(30, boxHeight(personUnion) * 0.06)
  } else {
    bottomMargin = Math.max(30, boxHeight(groupBox) * 0.10)
  }

  const padded = clipBox(
    {
      x1: groupBox.x1 - sideMargin,
      y1: groupBox.y1 - topMargin,
      x2: groupBox.x2 + sideMargin,
      y2: groupBox.y2 + bottomMargin,
    },
    width,
    height,
  )

  const squareSide = Math.max(boxWidth(padded), boxHeight(padded))

  let centerX = boxCx(padded)
  let centerY = boxCy(padded)

  if (people.length > 0) {
    const personUnion = unionBoxes(people)
    const desiredTop = Math.max(0, personUnion.y1 - topMargin)
    const desiredBottom = Math.min(height, personUnion.y2 + bottomMargin)
    centerY = ((desiredTop + desiredBottom) / 2) - squareSide * 0.04
  }

  let x1 = centerX - squareSide / 2
  let y1 = centerY - squareSide / 2
  let x2 = x1 + squareSide
  let y2 = y1 + squareSide

  if (x1 < 0) {
    x2 -= x1
    x1 = 0
  }
  if (y1 < 0) {
    y2 -= y1
    y1 = 0
  }
  if (x2 > width) {
    const shift = x2 - width
    x1 -= shift
    x2 = width
  }
  if (y2 > height) {
    const shift = y2 - height
    y1 -= shift
    y2 = height
  }

  let crop = clipBox({ x1, y1, x2, y2 }, width, height)

  const finalSide = Math.min(boxWidth(crop), boxHeight(crop))
  crop = clipBox(
    {
      x1: crop.x1,
      y1: crop.y1,
      x2: crop.x1 + finalSide,
      y2: crop.y1 + finalSide,
    },
    width,
    height,
  )

  return crop
}

// Warm cinematic / golden hour filter inspired by Retiro Running's Instagram aesthetic
// - Warm color temperature with golden tones
// - Lifted/faded blacks (film-like quality)
// - Orange/teal color grading (warm highlights, cooler shadows)
// - Subtle vignette for focus
// - Good contrast without being harsh
async function applyRealisticPreset(imageBuffer: Buffer): Promise<Buffer> {
  const image = sharp(imageBuffer)
  const metadata = await image.metadata()
  const width = metadata.width || OUTPUT_SIZE
  const height = metadata.height || OUTPUT_SIZE

  const { data, info } = await image
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true })

  const pixels = new Uint8Array(data)
  const channels = info.channels

  const cx = width / 2
  const cy = height / 2
  const maxDist = Math.sqrt(cx * cx + cy * cy)

  // Filter parameters for warm afternoon sunset look
  const BRIGHTNESS = 1.04           // Slight brightness boost
  const CONTRAST = 1.10             // Good contrast
  const SATURATION = 1.12           // Boost saturation for sunset warmth
  const LIFT_BLACKS = 10            // Lift shadows for film look (0-255 scale)
  const WARM_SHIFT_R = 1.12         // Strong red channel boost for sunset
  const WARM_SHIFT_G = 1.04         // Slight green/yellow boost for golden tones
  const COOL_SHIFT_B = 0.88         // Stronger blue reduction for warmth
  const SHADOW_TEAL_THRESHOLD = 80  // Below this luminance, add teal
  const SHADOW_TEAL_STRENGTH = 0.05 // Subtle teal in shadows
  const HIGHLIGHT_WARMTH = 0.08     // Strong warmth in highlights (sunset glow)
  const HIGHLIGHT_ORANGE = 0.03     // Add orange to highlights
  const VIGNETTE_STRENGTH = 0.35    // Strong vignette for dramatic focus
  const VIGNETTE_POWER = 1.4        // Softer falloff for natural look

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * channels

      let r = pixels[idx]
      let g = pixels[idx + 1]
      let b = pixels[idx + 2]

      // 1. Lift blacks (raise the floor) - creates film-like faded look
      r = r + LIFT_BLACKS * (1 - r / 255)
      g = g + LIFT_BLACKS * (1 - g / 255)
      b = b + LIFT_BLACKS * (1 - b / 255)

      // 2. Apply brightness
      r = r * BRIGHTNESS
      g = g * BRIGHTNESS
      b = b * BRIGHTNESS

      // 3. Apply contrast (around lifted midpoint)
      const midpoint = 128 + LIFT_BLACKS / 2
      r = (r - midpoint) * CONTRAST + midpoint
      g = (g - midpoint) * CONTRAST + midpoint
      b = (b - midpoint) * CONTRAST + midpoint

      // 4. Apply saturation
      const gray = 0.299 * r + 0.587 * g + 0.114 * b
      r = gray + (r - gray) * SATURATION
      g = gray + (g - gray) * SATURATION
      b = gray + (b - gray) * SATURATION

      // 5. Warm color grading - orange/teal split toning
      // Warm up highlights with sunset orange glow
      if (gray > 128) {
        const highlightFactor = (gray - 128) / 127
        r = r + (255 - r) * highlightFactor * HIGHLIGHT_WARMTH
        // Add orange tint to highlights (boost red, slight green for orange)
        r = r + (255 - r) * highlightFactor * HIGHLIGHT_ORANGE
        g = g + (200 - g) * highlightFactor * HIGHLIGHT_ORANGE * 0.5
      }

      // Add teal to shadows
      if (gray < SHADOW_TEAL_THRESHOLD) {
        const shadowFactor = (SHADOW_TEAL_THRESHOLD - gray) / SHADOW_TEAL_THRESHOLD
        g = g + (128 - g) * shadowFactor * SHADOW_TEAL_STRENGTH
        b = b + (140 - b) * shadowFactor * SHADOW_TEAL_STRENGTH
      }

      // 6. Overall warm shift
      r = r * WARM_SHIFT_R
      g = g * WARM_SHIFT_G
      b = b * COOL_SHIFT_B

      // 7. Vignette effect
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2)
      let vignette = 1.0 - VIGNETTE_STRENGTH * Math.pow(dist / maxDist, VIGNETTE_POWER)
      vignette = Math.max(1.0 - VIGNETTE_STRENGTH, Math.min(1.0, vignette))

      r = r * vignette
      g = g * vignette
      b = b * vignette

      // Clamp and store
      pixels[idx] = Math.max(0, Math.min(255, Math.round(r)))
      pixels[idx + 1] = Math.max(0, Math.min(255, Math.round(g)))
      pixels[idx + 2] = Math.max(0, Math.min(255, Math.round(b)))
    }
  }

  return sharp(Buffer.from(pixels), {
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
  createDebug: boolean = true,
): Promise<EditResult> {
  try {
    const metadata = await sharp(imageBuffer).metadata()
    const width = metadata.width || 1000
    const height = metadata.height || 1000

    const people = await detectPeople(imageBuffer, width, height)
    const faces = await detectFaces(imageBuffer, people, width, height)
    const crop = computeSquareCrop(width, height, people, faces)

    const croppedBuffer = await sharp(imageBuffer)
      .extract({
        left: Math.round(crop.x1),
        top: Math.round(crop.y1),
        width: Math.round(boxWidth(crop)),
        height: Math.round(boxHeight(crop)),
      })
      .toBuffer()

    const editedBuffer = await applyRealisticPreset(croppedBuffer)

    let debugBuffer: Buffer | undefined
    if (createDebug) {
      const debugMaxSize = 1200
      const scale = Math.min(debugMaxSize / width, debugMaxSize / height, 1)
      const debugWidth = Math.round(width * scale)
      const debugHeight = Math.round(height * scale)

      const scaleBox = (b: Box, color: string, strokeWidth: number) => `
        <rect
          x="${Math.round(b.x1 * scale)}"
          y="${Math.round(b.y1 * scale)}"
          width="${Math.round(boxWidth(b) * scale)}"
          height="${Math.round(boxHeight(b) * scale)}"
          fill="none"
          stroke="${color}"
          stroke-width="${strokeWidth}"
        />
      `

      const svgOverlay = `
        <svg width="${debugWidth}" height="${debugHeight}">
          ${people.map((b) => scaleBox(b, 'lime', 2)).join('\n')}
          ${faces.map((b) => scaleBox(b, 'blue', 2)).join('\n')}
          ${scaleBox(crop, 'red', 4)}
        </svg>
      `

      debugBuffer = await sharp(imageBuffer)
        .resize(debugWidth, debugHeight, { fit: 'fill' })
        .composite([{ input: Buffer.from(svgOverlay), top: 0, left: 0 }])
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
  onProgress?: (message: string) => void,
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
