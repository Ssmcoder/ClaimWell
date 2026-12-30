/** A CDN may return less than requested. Advance only over contiguous,
 * completely received bytes of the same bounded resource. */
export function assetRange(header: string | null, offset: number, end: number, known?: number) {
  const m = header?.match(/^bytes (\d+)-(\d+)\/(\d+)$/)
  if (!m) throw Error('Invalid asset range')
  const start = Number(m[1]),
    last = Number(m[2]),
    total = Number(m[3])
  if (
    start !== offset ||
    last < offset ||
    last > Math.min(end, total - 1) ||
    total > 100000000 ||
    (known !== undefined && known !== total)
  )
    throw Error('Invalid asset range')
  return { total, length: last - offset + 1 }
}
