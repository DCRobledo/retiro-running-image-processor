import { NextRequest, NextResponse } from 'next/server'
import { spawn, ChildProcess } from 'child_process'
import { list, get, put } from '@vercel/blob'
import path from 'path'
import fs from 'fs/promises'
import os from 'os'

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

const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif']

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
    return files.filter((f) =>
      IMAGE_EXTENSIONS.some((ext) => f.toLowerCase().endsWith(ext))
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

async function downloadBlobsToFolder(sessionId: string, folder: string, localDir: string): Promise<number> {
  await ensureDir(localDir)
  
  const prefix = `${sessionId}/${folder}/`
  const { blobs } = await list({ prefix })
  
  let count = 0
  for (const blob of blobs) {
    const ext = blob.pathname.substring(blob.pathname.lastIndexOf('.')).toLowerCase()
    if (!IMAGE_EXTENSIONS.includes(ext)) continue
    
    const result = await get(blob.pathname, { access: 'private' })
    if (result && result.statusCode !== 304) {
      const arrayBuffer = await new Response(result.stream).arrayBuffer()
      const buffer = Buffer.from(arrayBuffer)
      const fileName = blob.pathname.split('/').pop() || 'image'
      await fs.writeFile(path.join(localDir, fileName), buffer)
      count++
    }
  }
  
  return count
}

async function uploadFolderToBlob(localDir: string, sessionId: string, folder: string): Promise<number> {
  try {
    const files = await fs.readdir(localDir)
    let count = 0
    
    for (const file of files) {
      const ext = path.extname(file).toLowerCase()
      if (!IMAGE_EXTENSIONS.includes(ext)) continue
      
      const filePath = path.join(localDir, file)
      const fileBuffer = await fs.readFile(filePath)
      const pathname = `${sessionId}/${folder}/${file}`
      
      await put(pathname, fileBuffer, { access: 'private' })
      count++
    }
    
    return count
  } catch {
    return 0
  }
}

async function cleanupTempDir(dir: string) {
  try {
    await fs.rm(dir, { recursive: true, force: true })
  } catch {
    // Ignore cleanup errors
  }
}

export async function POST(request: NextRequest) {
  const tempDir = path.join(os.tmpdir(), `pipeline_${Date.now()}`)
  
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

    // Define local folder paths in temp directory
    const inputFolder = path.join(tempDir, 'input')
    const filteredFolder = path.join(tempDir, 'filtered')
    const editedFolder = path.join(tempDir, 'edited')
    const debugFolder = path.join(tempDir, 'debug')
    const reportFile = path.join(tempDir, 'filter_report.csv')
    const promptFile = path.join(tempDir, 'prompt.txt')

    // Create temp directories
    await ensureDir(inputFolder)
    await ensureDir(filteredFolder)
    await ensureDir(editedFolder)
    await ensureDir(debugFolder)

    // Download input images from Blob to local temp
    logs.push('[INFO] Downloading input images from storage...')
    const inputCount = await downloadBlobsToFolder(sessionId, 'input', inputFolder)
    logs.push(`[INFO] Downloaded ${inputCount} images`)

    if (inputCount === 0) {
      await cleanupTempDir(tempDir)
      return NextResponse.json({
        success: false,
        logs: ['[ERROR] No images found in input folder'],
        error: 'No images to process',
      } as PipelineResult)
    }

    // Write prompt to file
    await fs.writeFile(promptFile, prompt, 'utf-8')

    const env = {
      OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    }

    // Step 1: Run filter_photos.py
    logs.push('[INFO] Starting filtering pipeline...')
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
      await cleanupTempDir(tempDir)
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
      await cleanupTempDir(tempDir)
      return NextResponse.json({
        success: false,
        logs,
        error: 'Edit pipeline failed',
      } as PipelineResult)
    }

    logs.push('[INFO] Editing complete.')

    // Upload results back to Blob
    logs.push('[INFO] Uploading results to storage...')
    
    const [uploadedFiltered, uploadedEdited, uploadedDebug] = await Promise.all([
      uploadFolderToBlob(filteredFolder, sessionId, 'filtered'),
      uploadFolderToBlob(editedFolder, sessionId, 'edited'),
      uploadFolderToBlob(debugFolder, sessionId, 'debug'),
    ])

    logs.push(`[INFO] Uploaded ${uploadedFiltered} filtered, ${uploadedEdited} edited, ${uploadedDebug} debug images`)
    logs.push('[SUCCESS] Pipeline completed successfully!')

    // Parse summary from filter script output
    const parsedSummary = parseSummaryFromLogs(logs)

    const summary = {
      input: inputCount,
      filtered: filteredCount,
      edited: uploadedEdited,
      debug: uploadedDebug,
      selected: parsedSummary.selected || filteredCount,
      rejected: parsedSummary.rejected || (inputCount - filteredCount),
      errors: parsedSummary.errors,
    }

    // Cleanup temp directory
    await cleanupTempDir(tempDir)

    return NextResponse.json({
      success: true,
      logs,
      summary,
    } as PipelineResult)
  } catch (error) {
    await cleanupTempDir(tempDir)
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
