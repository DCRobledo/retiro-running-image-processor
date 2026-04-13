import { NextRequest, NextResponse } from 'next/server'

// Simulated pipeline execution
// In a real desktop app, this would spawn Python subprocesses
export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { workingFolder, promptFile } = body

    if (!workingFolder || !promptFile) {
      return NextResponse.json({ error: 'Working folder and prompt file are required' }, { status: 400 })
    }

    // Simulate pipeline execution with a delay
    // In production, this would:
    // 1. Run filter_photos.py --source <input> --target <filtered> --report <csv> --prompt-file <prompt>
    // 2. Run edit_photos.py --input <filtered> --output <edited> --debug-output <debug>
    
    await new Promise((resolve) => setTimeout(resolve, 2000))

    const logs = [
      '[INFO] Starting filtering pipeline...',
      `[INFO] Source folder: ${workingFolder}/selected`,
      `[INFO] Prompt file: ${promptFile}`,
      '[INFO] Processing 12 images...',
      '[INFO] Filtering complete. 5 images selected.',
      '[INFO] Starting editing pipeline...',
      '[INFO] Applying enhancements...',
      '[INFO] Editing complete. 3 images processed.',
      '[SUCCESS] Pipeline completed successfully!',
    ]

    const summary = {
      input: 12,
      filtered: 5,
      edited: 3,
      debug: 2,
      selected: 5,
      rejected: 7,
      errors: 0,
    }

    return NextResponse.json({
      success: true,
      logs,
      summary,
    })
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : 'Pipeline execution failed',
        logs: ['[ERROR] Pipeline failed to execute'],
      },
      { status: 500 }
    )
  }
}
