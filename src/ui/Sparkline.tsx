
export function Sparkline({
  values,
  width = 64,
  height = 20,
  color = 'currentColor',
  fill = 'transparent',
  strokeWidth = 1.5,
}: {
  values: number[]
  width?: number
  height?: number
  color?: string
  fill?: string
  strokeWidth?: number
}) {
  if (values.length === 0) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min || 1
  const pad = 4
  const points = values.map((v, i) => {
    const x = pad + (i / Math.max(values.length - 1, 1)) * (width - pad * 2)
    const y = height - pad - ((v - min) / range) * (height - pad * 2)
    return `${x},${y}`
  }).join(' ')

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      fill="none"
      aria-hidden
      className={strokeWidth > 0 ? 'opacity-80' : 'hidden'}
    >
      <polyline
        points={points}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={fill}
      />
    </svg>
  )
}
