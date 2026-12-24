/** Reads QR codes off a playing camera video, in the browser only. */
export type QrReader = (video: HTMLVideoElement) => Promise<string | null>

/** The part of the Shape Detection API used here; it is not in TypeScript's DOM types yet. */
type DetectorClass = {
  new (options: {
    formats: string[]
  }): {
    detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]>
  }
  getSupportedFormats: () => Promise<string[]>
}

/**
 * Sides of the picture handed to jsQR, taken in turn. Shrinking a frame averages out the
 * grain of a phone camera in a dim room, which jsQR cannot read through at full size;
 * the larger one is for a ticket held far away.
 */
const SIDES = [320, 480]

/**
 * The browser's own detector where there is one (Chrome on Android), otherwise jsQR,
 * downloaded on first use: Safari and every other iPhone browser have no detector.
 */
export async function createQrReader(): Promise<QrReader> {
  const Detector = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector
  // Some phones have the class but no scanner behind it, and then list no formats.
  const formats = await Detector?.getSupportedFormats().catch((): string[] => [])
  if (Detector && formats?.includes('qr_code')) {
    const detector = new Detector({ formats: ['qr_code'] })
    return async (video) => (await detector.detect(video))[0]?.rawValue || null
  }

  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('NO_CANVAS')
  let turn = 0
  return async (video) => {
    // The middle square, which is the part of the picture the host sees.
    const side = Math.min(video.videoWidth, video.videoHeight)
    if (side === 0) return null
    const size = Math.min(side, SIDES[turn++ % SIDES.length] ?? side)
    // Setting the size also resets the context, so the smoothing is asked for each time.
    canvas.width = canvas.height = size
    context.imageSmoothingQuality = 'high'
    const left = (video.videoWidth - side) / 2
    const top = (video.videoHeight - side) / 2
    context.drawImage(video, left, top, side, side, 0, 0, size, size)
    const { data } = context.getImageData(0, 0, size, size)
    return jsQR(data, size, size, { inversionAttempts: 'dontInvert' })?.data || null
  }
}
