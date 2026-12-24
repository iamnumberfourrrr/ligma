import qrcode from 'qrcode-generator'
import { useMemo } from 'react'
import { useI18n } from '#/i18n'

/**
 * A real, scannable QR code as inline SVG (dark on white, with the quiet zone the spec
 * asks for). Use for ticket links and VietQR payloads (src/lib/vietqr.ts).
 */
export function QR({
  value,
  size = 200,
  label,
  className = '',
}: {
  value: string
  /** Rendered width and height in pixels. */
  size?: number
  /** Accessible name; defaults to "QR code". */
  label?: string
  className?: string
}) {
  const { t } = useI18n()
  const { path, cells } = useMemo(() => {
    // Type 0 picks the smallest version that fits; M recovers about 15% damage.
    const code = qrcode(0, 'M')
    code.addData(value, 'Byte')
    code.make()
    const count = code.getModuleCount()
    let d = ''
    for (let y = 0; y < count; y++) {
      for (let x = 0; x < count; x++) {
        if (code.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`
      }
    }
    return { path: d, cells: count + 8 }
  }, [value])
  return (
    <svg
      className={`qr ${className}`}
      viewBox={`0 0 ${cells} ${cells}`}
      width={size}
      height={size}
      role="img"
      aria-label={label ?? t('qr.label')}
      shapeRendering="crispEdges"
    >
      <rect width={cells} height={cells} fill="#fff" />
      <path d={path} fill="#111" />
    </svg>
  )
}
