import { generateText, Output } from 'ai'
import { openai } from '@ai-sdk/openai'
import { z } from 'zod'

// One vision call sees all images at once up to this size. Beyond it we
// chunk — large batches degrade model accuracy and burn output tokens.
// Burst photos are typically adjacent in upload order, so chunking by order
// catches the common case without overlap.
const BATCH_SIZE = 25

const SYSTEM_PROMPT = `You are deduplicating a batch of running event photos.

Your job: identify groups of photos that are *visually near-identical*. These are typically burst-mode frames of the same moment — same subject(s), same scene, same composition, same pose, taken within a second or two of each other.

Do NOT group photos that are merely thematically similar (same race, same person in different poses, same background but a different action). A group should only contain photos a human would consider redundant — keeping only one would not lose any meaningful content.

Each photo is labeled with its filename in the prompt. Use those exact filenames in your response.

Return a JSON object of the form:
{
  "groups": [
    { "best": "<filename>", "duplicates": ["<filename>", ...] }
  ]
}

- "best" is the single photo from the group with the clearest subject, sharpest focus, best composition, and (if relevant) most open eyes.
- "duplicates" lists every OTHER member of the group (excluding "best").
- Singletons (photos with no near-duplicates) MUST NOT appear anywhere in the response.
- If no near-duplicates exist in the batch, return { "groups": [] }.`

const DedupeSchema = z.object({
  groups: z.array(
    z.object({
      best: z.string(),
      duplicates: z.array(z.string()),
    })
  ),
})

export interface DedupeAiInput {
  filename: string
  image: Buffer
}

export interface DedupeGroup {
  best: string
  duplicates: string[]
}

export interface DedupeAiResult {
  keptFilenames: Set<string>
  droppedFilenames: Set<string>
  groups: DedupeGroup[]
  errors: number
}

export async function dedupeAi(
  images: DedupeAiInput[],
  onProgress?: (msg: string) => void
): Promise<DedupeAiResult> {
  const groups: DedupeGroup[] = []
  const dropped = new Set<string>()
  let errors = 0

  if (images.length < 2) {
    return {
      keptFilenames: new Set(images.map((i) => i.filename)),
      droppedFilenames: dropped,
      groups,
      errors,
    }
  }

  for (let start = 0; start < images.length; start += BATCH_SIZE) {
    const batch = images.slice(start, start + BATCH_SIZE)
    const batchEnd = start + batch.length
    onProgress?.(
      `Analyzing batch ${start + 1}-${batchEnd} of ${images.length}...`
    )

    const userContent: Array<
      { type: 'text'; text: string } | { type: 'image'; image: Buffer }
    > = []
    for (const img of batch) {
      userContent.push({ type: 'text', text: `Filename: ${img.filename}` })
      userContent.push({ type: 'image', image: img.image })
    }
    userContent.push({
      type: 'text',
      text: 'Now identify the duplicate groups using the filenames above.',
    })

    try {
      const result = await generateText({
        model: openai('gpt-4o-mini'),
        output: Output.object({ schema: DedupeSchema }),
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: userContent },
        ],
        maxOutputTokens: 1000,
      })

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let parsed = (result as any)._output as
        | z.infer<typeof DedupeSchema>
        | undefined
      if (!parsed && result.text) {
        try {
          parsed = DedupeSchema.parse(JSON.parse(result.text))
        } catch {
          // fall through
        }
      }
      if (!parsed) {
        onProgress?.(`  [WARN] Could not parse dedup response for batch ${start + 1}-${batchEnd}`)
        errors++
        continue
      }

      const batchFilenames = new Set(batch.map((b) => b.filename))
      for (const g of parsed.groups) {
        if (!batchFilenames.has(g.best)) continue
        const validDups = g.duplicates.filter(
          (f) => batchFilenames.has(f) && f !== g.best && !dropped.has(f)
        )
        if (validDups.length === 0) continue

        groups.push({ best: g.best, duplicates: validDups })
        for (const d of validDups) dropped.add(d)
        onProgress?.(
          `  Group: keep ${g.best}, drop ${validDups.join(', ')}`
        )
      }
    } catch (err) {
      errors++
      onProgress?.(
        `  [ERROR] Dedup batch ${start + 1}-${batchEnd}: ${err instanceof Error ? err.message : 'unknown error'}`
      )
    }
  }

  const kept = new Set<string>()
  for (const img of images) {
    if (!dropped.has(img.filename)) kept.add(img.filename)
  }

  return {
    keptFilenames: kept,
    droppedFilenames: dropped,
    groups,
    errors,
  }
}
