import { NextResponse } from 'next/server'
import { readFile } from 'fs/promises'
import { join } from 'path'

export async function GET() {
  try {
    const promptPath = join(process.cwd(), 'prompts', 'photo_filter.md')
    const content = await readFile(promptPath, 'utf-8')
    return NextResponse.json({ content })
  } catch {
    return NextResponse.json({ error: 'Default prompt not found' }, { status: 404 })
  }
}
