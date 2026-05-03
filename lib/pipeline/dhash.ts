import sharp from 'sharp'

const ZERO = BigInt(0)
const ONE = BigInt(1)

export async function dhash64(buffer: Buffer): Promise<bigint> {
  const raw = await sharp(buffer)
    .greyscale()
    .resize(9, 8, { fit: 'fill', kernel: 'lanczos3' })
    .raw()
    .toBuffer()

  let h = ZERO
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const left = raw[y * 9 + x]
      const right = raw[y * 9 + x + 1]
      h = (h << ONE) | (left < right ? ONE : ZERO)
    }
  }
  return h
}

export function hamming(a: bigint, b: bigint): number {
  let x = a ^ b
  let count = 0
  while (x !== ZERO) {
    x &= x - ONE
    count++
  }
  return count
}

export function toHex(h: bigint): string {
  return h.toString(16).padStart(16, '0')
}

export function fromHex(s: string): bigint {
  return BigInt('0x' + s)
}
