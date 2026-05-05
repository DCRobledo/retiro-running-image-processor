import { generateText, Output } from 'ai'
import { openai } from '@ai-sdk/openai'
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
  imageData: Buffer,
  filename: string,
  promptText: string,
  minScore: number = 70
): Promise<PhotoDecision> {
  try {
    const result = await generateText({
      model: openai('gpt-4o-mini'),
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
            { type: 'image', image: imageData },
          ],
        },
      ],
      maxOutputTokens: 500,
    })

    // AI SDK 6 returns the parsed object in _output, not object
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const analysis = (result as any)._output as z.infer<typeof PhotoAnalysisSchema> | undefined
    
    if (!analysis) {
      // Fallback: try to parse the text response as JSON
      if (result.text) {
        try {
          const parsed = JSON.parse(result.text)
          const validated = PhotoAnalysisSchema.parse(parsed)
          return {
            filename,
            keep: validated.keep && validated.promising_score >= minScore,
            promisingScore: validated.promising_score,
            hasFaces: validated.has_faces,
            hasCroppedPeople: validated.has_cropped_people,
            eyesOpen: validated.eyes_open,
            compositionQuality: validated.composition_quality,
            instagramPotential: validated.instagram_potential,
            confidence: validated.confidence,
            primaryReason: validated.primary_reason,
            secondaryNotes: validated.secondary_notes,
          }
        } catch {
          throw new Error('Failed to parse analysis response')
        }
      }
      throw new Error('No analysis received')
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
  image: Buffer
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

    const decision = await analyzeImage(image.image, image.filename, promptText, minScore)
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
