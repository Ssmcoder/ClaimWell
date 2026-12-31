// Re-render only the visible crop and masks. Never send the original file or its metadata.
export async function resizedImage(file: File, rotation: number, masks: number[][], crop?: number[]) {
  const image = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  try {
    const fullWidth = rotation % 180 ? image.height : image.width
    const fullHeight = rotation % 180 ? image.width : image.height
    const [left, top, width, height] = crop || [0, 0, fullWidth, fullHeight]
    const scale = Math.min(1, 2048 / Math.max(width, height))
    canvas.width = Math.max(1, Math.floor(width * scale))
    canvas.height = Math.max(1, Math.floor(height * scale))
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.scale(canvas.width / width, canvas.height / height)
    ctx.translate(-left, -top)
    ctx.save()
    ctx.translate(fullWidth / 2, fullHeight / 2)
    ctx.rotate((rotation * Math.PI) / 180)
    ctx.drawImage(image, -image.width / 2, -image.height / 2)
    ctx.restore()
    ctx.fillStyle = '#132526'
    for (const [x, y, w, h] of masks) ctx.fillRect(x, y, w, h)
    // Reserve room for base64 and JSON within the 4 MB request budget.
    for (const quality of [0.9, 0.74, 0.58]) {
      const data = canvas.toDataURL('image/jpeg', quality).split(',')[1]
      if (data && data.length < 3_990_000) return data
    }
    throw Error('size')
  } finally {
    image.close()
    canvas.width = canvas.height = 0
  }
}
