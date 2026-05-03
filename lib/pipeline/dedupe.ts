import type { PhotoDecision } from './filter-photos'
import { fromHex, hamming } from './dhash'

export const DHASH_HAMMING_THRESHOLD = 10
export const BURST_WINDOW_MS = 3000

export interface ImageMeta {
  takenAt: Date | null
  phash: bigint | null
}

interface ClusterResult {
  decisions: PhotoDecision[]
  duplicatesDropped: number
}

export function clusterAndMarkDuplicates(
  decisions: PhotoDecision[],
  metaByFilename: Map<string, ImageMeta>,
  pinnedSet: Set<string>
): ClusterResult {
  if (decisions.length < 2) {
    return { decisions: [...decisions], duplicatesDropped: 0 }
  }

  const candidates = decisions
    .map((d, idx) => ({ d, idx }))
    .filter(({ d }) => d.keep && !d.error)

  if (candidates.length < 2) {
    return { decisions: [...decisions], duplicatesDropped: 0 }
  }

  const parent = new Array(candidates.length).fill(0).map((_, i) => i)
  const find = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  const union = (a: number, b: number) => {
    const ra = find(a)
    const rb = find(b)
    if (ra !== rb) parent[ra] = rb
  }

  const withTime: number[] = []
  const noTime: number[] = []
  for (let i = 0; i < candidates.length; i++) {
    const meta = metaByFilename.get(candidates[i].d.filename)
    if (meta?.takenAt) withTime.push(i)
    else noTime.push(i)
  }

  withTime.sort((a, b) => {
    const ta = metaByFilename.get(candidates[a].d.filename)!.takenAt!.getTime()
    const tb = metaByFilename.get(candidates[b].d.filename)!.takenAt!.getTime()
    return ta - tb
  })

  const tryUnion = (i: number, j: number) => {
    const hi = metaByFilename.get(candidates[i].d.filename)?.phash
    const hj = metaByFilename.get(candidates[j].d.filename)?.phash
    if (hi == null || hj == null) return
    if (hamming(hi, hj) <= DHASH_HAMMING_THRESHOLD) union(i, j)
  }

  for (let a = 0; a < withTime.length; a++) {
    const i = withTime[a]
    const ti = metaByFilename.get(candidates[i].d.filename)!.takenAt!.getTime()
    for (let b = a + 1; b < withTime.length; b++) {
      const j = withTime[b]
      const tj = metaByFilename.get(candidates[j].d.filename)!.takenAt!.getTime()
      if (tj - ti > BURST_WINDOW_MS) break
      tryUnion(i, j)
    }
  }

  for (const i of noTime) {
    for (let j = 0; j < candidates.length; j++) {
      if (i === j) continue
      tryUnion(i, j)
    }
  }

  const clusters = new Map<number, number[]>()
  for (let i = 0; i < candidates.length; i++) {
    const root = find(i)
    const arr = clusters.get(root) ?? []
    arr.push(i)
    clusters.set(root, arr)
  }

  const result = [...decisions]
  let dropped = 0

  for (const members of clusters.values()) {
    if (members.length < 2) continue

    const winnerLocalIdx = members.reduce((best, cur) => {
      const ad = candidates[best].d
      const bd = candidates[cur].d
      const af = ad.filename
      const bf = bd.filename
      const aPinned = pinnedSet.has(af)
      const bPinned = pinnedSet.has(bf)
      if (aPinned !== bPinned) return aPinned ? best : cur

      if (bd.promisingScore !== ad.promisingScore)
        return bd.promisingScore > ad.promisingScore ? cur : best
      if (bd.compositionQuality !== ad.compositionQuality)
        return bd.compositionQuality > ad.compositionQuality ? cur : best
      if (bd.confidence !== ad.confidence)
        return bd.confidence > ad.confidence ? cur : best

      const at = metaByFilename.get(af)?.takenAt?.getTime() ?? Number.POSITIVE_INFINITY
      const bt = metaByFilename.get(bf)?.takenAt?.getTime() ?? Number.POSITIVE_INFINITY
      if (at !== bt) return bt < at ? cur : best

      return bf < af ? cur : best
    }, members[0])

    const winner = candidates[winnerLocalIdx].d.filename

    for (const m of members) {
      if (m === winnerLocalIdx) continue
      const origIdx = candidates[m].idx
      const loser = result[origIdx]
      result[origIdx] = {
        ...loser,
        keep: false,
        primaryReason: `Near-duplicate of ${winner}`,
      }
      dropped++
    }
  }

  return { decisions: result, duplicatesDropped: dropped }
}
