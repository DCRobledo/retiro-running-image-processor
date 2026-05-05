import { promises as fs } from 'node:fs'
import path from 'node:path'

const STORAGE_ROOT = path.resolve(
  process.env.STORAGE_DIR || path.join(process.cwd(), '.data')
)

export interface StoredFile {
  pathname: string
  size: number
  url: string
}

function assertSafePathname(pathname: string): void {
  if (
    !pathname ||
    pathname.includes('..') ||
    pathname.startsWith('/') ||
    pathname.startsWith('\\') ||
    /[\0]/.test(pathname)
  ) {
    throw new Error(`Unsafe pathname: ${pathname}`)
  }
}

function toAbsolute(pathname: string): string {
  assertSafePathname(pathname)
  const abs = path.resolve(STORAGE_ROOT, pathname)
  const rel = path.relative(STORAGE_ROOT, abs)
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Pathname escapes storage root: ${pathname}`)
  }
  return abs
}

export function urlFor(pathname: string): string {
  return `/api/images/serve?pathname=${encodeURIComponent(pathname)}`
}

export async function writeBlob(
  pathname: string,
  data: Buffer | Uint8Array | string
): Promise<StoredFile> {
  const abs = toAbsolute(pathname)
  await fs.mkdir(path.dirname(abs), { recursive: true })
  const buf =
    typeof data === 'string'
      ? Buffer.from(data, 'utf8')
      : Buffer.isBuffer(data)
        ? data
        : Buffer.from(data)
  await fs.writeFile(abs, buf)
  return { pathname, size: buf.byteLength, url: urlFor(pathname) }
}

export async function readBlob(pathname: string): Promise<Buffer> {
  return fs.readFile(toAbsolute(pathname))
}

export async function readBlobIfExists(pathname: string): Promise<Buffer | null> {
  try {
    return await fs.readFile(toAbsolute(pathname))
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
}

export async function listBlobs(prefix: string): Promise<StoredFile[]> {
  // prefix is "<sessionId>/<folder>/"; return every file at any depth below it.
  if (!prefix) return []
  assertSafePathname(prefix)
  const absDir = path.resolve(STORAGE_ROOT, prefix)
  const rel = path.relative(STORAGE_ROOT, absDir)
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(`Prefix escapes storage root: ${prefix}`)
  }

  let entries: string[]
  try {
    entries = await walk(absDir)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return []
    throw err
  }

  const results: StoredFile[] = []
  for (const abs of entries) {
    const stat = await fs.stat(abs)
    if (!stat.isFile()) continue
    const pathname = path
      .relative(STORAGE_ROOT, abs)
      .split(path.sep)
      .join('/')
    results.push({ pathname, size: stat.size, url: urlFor(pathname) })
  }
  return results
}

async function walk(dir: string): Promise<string[]> {
  const out: string[] = []
  const items = await fs.readdir(dir, { withFileTypes: true })
  for (const item of items) {
    const full = path.join(dir, item.name)
    if (item.isDirectory()) {
      out.push(...(await walk(full)))
    } else if (item.isFile()) {
      out.push(full)
    }
  }
  return out
}

export function absolutePath(pathname: string): string {
  return toAbsolute(pathname)
}
