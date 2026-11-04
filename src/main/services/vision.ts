export interface VisionImage {
  label: string
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  data: string
}

export function validateVisionImages(images: VisionImage[]): void {
  if (!Array.isArray(images) || images.length > 40 || images.some((i) => !i || !['image/jpeg', 'image/png', 'image/webp'].includes(i.mimeType) || typeof i.data !== 'string' || i.data.length > 700_000 || !/^[A-Za-z0-9+/]+=*$/.test(i.data) || typeof i.label !== 'string' || i.label.length > 200)) throw new Error('Bukti gambar tidak valid atau terlalu besar. Pakai video referensi yang lebih pendek.')
}
