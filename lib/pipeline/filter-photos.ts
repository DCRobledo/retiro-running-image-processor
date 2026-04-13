import { generateText, Output } from 'ai'
import { z } from 'zod'

export interface PhotoDecision {
  filename: string
  keep: boolean
  promisingScore: number
  hasFaces: boolean
  hasCroppedPeople: boolean
  eyesOpen: boolean
  compositionQuality: number
  instagramPotential: number
  confidence: number
  primaryReason: string
  secondaryNotes: string
  error?: string
}

export interface FilterResult {
  decisions: PhotoDecision[]
  selected: number
  rejected: number
  errors: number
}

const PhotoAnalysisSchema = z.object({
  keep: z.boolean(),
  promising_score: z.number().min(0).max(100),
  has_faces: z.boolean(),
  has_cropped_people: z.boolean(),
  eyes_open: z.boolean(),
  composition_quality: z.number().min(0).max(100),
  instagram_potential: z.number().min(0).max(100),
  confidence: z.number().min(0).max(100),
  primary_reason: z.string(),
  secondary_notes: z.string(),
})

async function analyzeImage(
  imageUrl: string,
  filename: string,
  promptText: string,
  minScore: number = 70
): Promise<PhotoDecision> {
  try {
    console.log(`[v0] Analyzing image: ${filename} with URL: ${imageUrl.substring(0, 100)}...`)
    
    const result = await generateText({
      model: 'openai/gpt-4o-mini',
      output: Output.object({ schema: PhotoAnalysisSchema }),
      messages: [
        {
          role: 'system',
          content: promptText,
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: `Analyze this image file: ${filename}` },
            { type: 'image', image: imageUrl },
          ],
        },
      ],
      maxOutputTokens: 500,
    })

    console.log(`[v0] generateText result:`, JSON.stringify(result, null, 2).substring(0, 500))
    console.log(`[v0] result.object:`, result.object)
    console.log(`[v0] result.text:`, result.text)

    const analysis = result.object
    if (!analysis) {
      console.error(`[v0] No analysis object - full result:`, result)
      throw new Error('No analysis object received')
    }

    const keepValue = analysis.keep && analysis.promising_score >= minScore

    return {
      filename,
      keep: keepValue,
      promisingScore: analysis.promising_score,
      hasFaces: analysis.has_faces,
      hasCroppedPeople: analysis.has_cropped_people,
      eyesOpen: analysis.eyes_open,
      compositionQuality: analysis.composition_quality,
      instagramPotential: analysis.instagram_potential,
      confidence: analysis.confidence,
      primaryReason: analysis.primary_reason,
      secondaryNotes: analysis.secondary_notes,
    }
  } catch (error) {
    return {
      filename,
      keep: false,
      promisingScore: 0,
      hasFaces: false,
      hasCroppedPeople: false,
      eyesOpen: false,
      compositionQuality: 0,
      instagramPotential: 0,
      confidence: 0,
      primaryReason: 'Processing error',
      secondaryNotes: '',
      error: error instanceof Error ? error.message : 'Unknown error',
    }
  }
}

export interface ImageInput {
  url: string
  filename: string
  pathname: string
}

export async function filterPhotos(
  images: ImageInput[],
  promptText: string,
  minScore: number = 70,
  onProgress?: (message: string) => void
): Promise<FilterResult> {
  const decisions: PhotoDecision[] = []
  let selected = 0
  let rejected = 0
  let errors = 0

  for (let i = 0; i < images.length; i++) {
    const image = images[i]
    onProgress?.(`[${i + 1}/${images.length}] Analyzing ${image.filename}...`)

    const decision = await analyzeImage(image.url, image.filename, promptText, minScore)
    decisions.push(decision)

    if (decision.error) {
      errors++
      onProgress?.(`  [ERROR] ${decision.error}`)
    } else if (decision.keep) {
      selected++
      onProgress?.(`  keep=true score=${decision.promisingScore} reason=${decision.primaryReason}`)
    } else {
      rejected++
      onProgress?.(`  keep=false score=${decision.promisingScore} reason=${decision.primaryReason}`)
    }
  }

  onProgress?.(`Summary: Selected=${selected}, Rejected=${rejected}, Errors=${errors}`)

  return { decisions, selected, rejected, errors }
}
