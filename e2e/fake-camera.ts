import { writeFileSync } from 'node:fs'
import qrcode from 'qrcode-generator'

/**
 * Writes a short, grainy video of a QR code on a grey wall, in the format Chromium takes as a
 * stand-in for a camera (--use-file-for-fake-video-capture).
 */
export function writeCameraVideo(path: string, value: string): void {
  const [width, height, cell] = [640, 480, 8]
  const code = qrcode(0, 'M')
  code.addData(value, 'Byte')
  code.make()
  const count = code.getModuleCount()
  const light = Buffer.alloc(width * height, 120)
  const left = Math.floor((width - count * cell) / 2)
  const top = Math.floor((height - count * cell) / 2)
  const quiet = 4 * cell
  for (let y = -quiet; y < count * cell + quiet; y++) {
    for (let x = -quiet; x < count * cell + quiet; x++) {
      const [row, column] = [Math.floor(y / cell), Math.floor(x / cell)]
      const inside = row >= 0 && column >= 0 && row < count && column < count
      light[(top + y) * width + left + x] = inside && code.isDark(row, column) ? 30 : 225
    }
  }
  // Grain like a phone camera's in a dim room, the same on every run.
  let seed = 1
  for (let i = 0; i < light.length; i++) {
    seed = (seed * 48271) % 2147483647
    light[i] = (light[i] ?? 0) + (seed % 41) - 20
  }
  const colour = Buffer.alloc((width * height) / 2, 128)
  const frame = Buffer.concat([Buffer.from('FRAME\n'), light, colour])
  const header = Buffer.from(`YUV4MPEG2 W${width} H${height} F10:1 Ip A1:1 C420jpeg\n`)
  writeFileSync(path, Buffer.concat([header, ...Array.from({ length: 10 }, () => frame)]))
}
