import { NextRequest, NextResponse } from 'next/server'
import { spawn, ChildProcess } from 'child_process'
import path from 'path'
import fs from 'fs/promises'

const UPLOAD_DIR = path.join(process.cwd(), 'tmp', 'uploads')

interface PipelineResult {
  success: boolean
  logs: string[]
  summary?: {
    input: number
    filtered: number
    edited: number
    debug: number
    selected: number
    rejected: number
    errors: number
  }
  error?: string
}

function runPythonScript(
  scriptPath: string,
  args: string[],
  env: Record<string, string | undefined>,
  cwd: string
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  return new Promise((resolve) => {
    const proc: ChildProcess = spawn('uv', ['run', scriptPath, ...args], {
      env: { ...process.env, ...env },
      cwd,
    })

    let stdout = ''
    let stderr = ''

    proc.stdout?.on('data', (data: Buffer) => {
      stdout += data.toString()
    })

    proc.stderr?.on('data', (data: Buffer) => {
      stderr += data.toString()
    })

    proc.on('close', (code: number | null) => {
      resolve({ stdout, stderr, exitCode: code ?? 1 })
    })

    proc.on('error', (err: Error) => {
      stderr += err.message
      resolve({ stdout, stderr, exitCode: 1 })
    })
  })
}

function parseSummaryFromLogs(logs: string[]): { selected: number; rejected: number; errors: number } {
  let selected = 0
  let rejected = 0
  let errors = 0

  for (const line of logs) {
    const selectedMatch = line.match(/Selected:\s*(\d+)/i)
    if (selectedMatch) {
      selected = parseInt(selectedMatch[1], 10)
    }
    const rejectedMatch = line.match(/Rejected:\s*(\d+)/i)
    if (rejectedMatch) {
      rejected = parseInt(rejectedMatch[1], 10)
    }
    const erroredMatch = line.match(/Errored:\s*(\d+)/i)
    if (erroredMatch) {
      errors = parseInt(erroredMatch[1], 10)
    }
  }

  return { selected, rejected, errors }
}

async function countFilesInFolder(folderPath: string): Promise<number> {
  try {
    const files = await fs.readdir(folderPath)
    const imageExtensions = ['.jpg', '.jpeg', '.png', '.webp', '.gif']
    return files.filter((f) =>
      imageExtensions.some((ext) => f.toLowerCase().endsWith(ext))
    ).length
  } catch {
    return 0
  }
}

async function ensureDir(dir: string) {
  try {
    await fs.access(dir)
  } catch {
    await fs.mkdir(dir, { recursive: true })
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()
    const { sessionId, prompt } = body

    if (!sessionId || !prompt) {
      return NextResponse.json(
        { error: 'Session ID and prompt are required' },
        { status: 400 }
      )
    }

    const logs: string[] = []
    const scriptsDir = path.join(process.cwd(), 'scripts')
    const sessionDir = path.join(UPLOAD_DIR, sessionId)

    // Define folder paths
    const inputFolder = path.join(sessionDir, 'input')
    const filteredFolder = path.join(sessionDir, 'filtered')
    const editedFolder = path.join(sessionDir, 'edited')
    const debugFolder = path.join(sessionDir, 'debug')
    const reportFile = path.join(sessionDir, 'filter_report.csv')
    const promptFile = path.join(sessionDir, 'prompt.txt')

    // Ensure output folders exist
    await ensureDir(filteredFolder)
    await ensureDir(editedFolder)
    await ensureDir(debugFolder)

    // Write prompt to file
    await fs.writeFile(promptFile, prompt, 'utf-8')

    const env = {
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    }

    // Count input images
    const inputCount = await countFilesInFolder(inputFolder)
    logs.push(`[INFO] Found ${inputCount} images in input folder`)

    if (inputCount === 0) {
      return NextResponse.json({
        success: false,
        logs: ['[ERROR] No images found in input folder'],
        error: 'No images to process',
      } as PipelineResult)
    }

    // Step 1: Run filter_photos.py
    logs.push('[INFO] Starting filtering pipeline...')
    logs.push(`[INFO] Source folder: ${inputFolder}`)
    logs.push(`[INFO] Prompt: ${prompt.substring(0, 100)}...`)

    const filterResult = await runPythonScript(
      path.join(scriptsDir, 'filter_photos.py'),
      [
        '--source', inputFolder,
        '--target', filteredFolder,
        '--report', reportFile,
        '--prompt-file', promptFile,
      ],
      env,
      scriptsDir
    )

    if (filterResult.stdout) {
      filterResult.stdout.split('\n').filter(Boolean).forEach((line) => {
        logs.push(`[FILTER] ${line}`)
      })
    }

    if (filterResult.stderr) {
      filterResult.stderr.split('\n').filter(Boolean).forEach((line) => {
        if (!line.includes('DeprecationWarning') && !line.includes('FutureWarning')) {
          logs.push(`[FILTER WARN] ${line}`)
        }
      })
    }

    if (filterResult.exitCode !== 0) {
      logs.push(`[ERROR] Filter script failed with exit code ${filterResult.exitCode}`)
      return NextResponse.json({
        success: false,
        logs,
        error: 'Filter pipeline failed',
      } as PipelineResult)
    }

    logs.push('[INFO] Filtering complete.')

    // Count filtered images
    const filteredCount = await countFilesInFolder(filteredFolder)
    logs.push(`[INFO] ${filteredCount} images passed filter`)

    // Step 2: Run edit_photos.py
    logs.push('[INFO] Starting editing pipeline...')

    const editResult = await runPythonScript(
      path.join(scriptsDir, 'edit_photos.py'),
      [
        '--input', filteredFolder,
        '--output', editedFolder,
        '--debug-output', debugFolder,
      ],
      env,
      scriptsDir
    )

    if (editResult.stdout) {
      editResult.stdout.split('\n').filter(Boolean).forEach((line) => {
        logs.push(`[EDIT] ${line}`)
      })
    }

    if (editResult.stderr) {
      editResult.stderr.split('\n').filter(Boolean).forEach((line) => {
        if (!line.includes('DeprecationWarning') && !line.includes('FutureWarning')) {
          logs.push(`[EDIT WARN] ${line}`)
        }
      })
    }

    if (editResult.exitCode !== 0) {
      logs.push(`[ERROR] Edit script failed with exit code ${editResult.exitCode}`)
      return NextResponse.json({
        success: false,
        logs,
        error: 'Edit pipeline failed',
      } as PipelineResult)
    }

    logs.push('[INFO] Editing complete.')
    logs.push('[SUCCESS] Pipeline completed successfully!')

    // Count output images
    const editedCount = await countFilesInFolder(editedFolder)
    const debugCount = await countFilesInFolder(debugFolder)

    // Parse summary from filter script output
    const parsedSummary = parseSummaryFromLogs(logs)

    const summary = {
      input: inputCount,
      filtered: filteredCount,
      edited: editedCount,
      debug: debugCount,
      selected: parsedSummary.selected || filteredCount,
      rejected: parsedSummary.rejected || (inputCount - filteredCount),
      errors: parsedSummary.errors,
    }

    return NextResponse.json({
      success: true,
      logs,
      summary,
    } as PipelineResult)
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Pipeline execution failed',
        logs: ['[ERROR] Pipeline failed to execute'],
      } as PipelineResult,
      { status: 500 }
    )
  }
}
