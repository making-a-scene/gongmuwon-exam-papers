import { useLayoutEffect, useRef, useState } from 'react'
import type { Block, Stroke } from '../domain'
export type Tool = 'off' | 'pen' | 'highlighter' | 'erase'
export function InkBlock({
  block,
  anchor,
  tool,
  strokes,
  change,
  hidden,
  font,
  penPointer,
  onFingerTap,
}: {
  block: Block
  anchor: string
  tool: Tool
  strokes: Stroke[]
  change: (s: Stroke[]) => void
  hidden: boolean
  font: number
  onFingerTap?: () => void
  penPointer: React.RefObject<number | null>
}) {
  const ref = useRef<HTMLDivElement>(null),
    frame = useRef<HTMLDivElement>(null),
    [size, set] = useState([1, 30]),
    [draft, draw] = useState<Stroke | null>(null)
  const drawing = useRef<number | null>(null)
  const finger = useRef<{
    id: number
    y: number
    startX: number
    startY: number
    tap: boolean
  } | null>(null)
  useLayoutEffect(
    () => () => {
      if (drawing.current !== null && penPointer.current === drawing.current)
        penPointer.current = null
    },
    [penPointer],
  )
  const saved = strokes.find((s) => s.anchor === anchor)
  const base = saved?.width
  useLayoutEffect(() => {
    const el = ref.current!,
      outer = frame.current!
    const measure = () => {
      const scale = Math.min(1, outer.clientWidth / (base || outer.clientWidth))
      set([scale, el.offsetHeight * scale])
    }
    const ob = new ResizeObserver(measure)
    ob.observe(el)
    ob.observe(outer)
    measure()
    return () => ob.disconnect()
  }, [base])
  const point = (e: React.PointerEvent<SVGSVGElement>): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect()
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height]
  }
  return (
    <div className="ink-frame" ref={frame} style={{ height: size[1] }}>
      <div
        className="ink-paper"
        ref={ref}
        style={{
          width: base ?? '100%',
          transform: 'scale(' + size[0] + ')',
          fontSize: saved?.font ?? font,
        }}
      >
        <div
          className="rich"
          dangerouslySetInnerHTML={{ __html: block.html }}
        />
        {block.images.map((src, i) => (
          <img key={i} src={src} alt={'문항 자료 ' + (i + 1)} />
        ))}
        {(!hidden || tool !== 'off') && (
          <svg
            className={'ink-layer ' + (tool !== 'off' ? 'drawing' : '')}
            onPointerDown={(e) => {
              if (tool === 'off') return
              if (e.pointerType === 'touch') {
                if (e.isPrimary && penPointer.current === null) {
                  finger.current = {
                    id: e.pointerId,
                    y: e.clientY,
                    startX: e.clientX,
                    startY: e.clientY,
                    tap: true,
                  }
                  e.currentTarget.setPointerCapture(e.pointerId)
                }
                if (!e.isPrimary && finger.current) finger.current.tap = false
                return
              }
              if (drawing.current !== null) return
              if (finger.current) finger.current.tap = false
              drawing.current = e.pointerId
              if (e.pointerType === 'pen') penPointer.current = e.pointerId
              e.preventDefault()
              e.stopPropagation()
              e.currentTarget.setPointerCapture(e.pointerId)
              const p = point(e)
              if (tool === 'erase') {
                const rect = e.currentTarget.getBoundingClientRect()
                change(
                  strokes.filter(
                    (s) =>
                      s.anchor !== anchor ||
                      !s.points.some(
                        ([x, y]) =>
                          Math.hypot(
                            (x - p[0]) * rect.width,
                            (y - p[1]) * rect.height,
                          ) < 16,
                      ),
                  ),
                )
                return
              }
              draw({
                anchor,
                tool,
                points: [p],
                width: ref.current!.clientWidth,
                font: saved?.font ?? font,
              })
            }}
            onPointerMove={(e) => {
              if (finger.current?.id === e.pointerId) {
                const dy = finger.current.y - e.clientY
                finger.current.y = e.clientY
                if (
                  Math.hypot(
                    e.clientX - finger.current.startX,
                    e.clientY - finger.current.startY,
                  ) > 6
                )
                  finger.current.tap = false
                if (penPointer.current === null && !finger.current.tap)
                  window.scrollBy({ top: dy, behavior: 'instant' })
                return
              }
              if (
                drawing.current === e.pointerId &&
                draft &&
                e.currentTarget.hasPointerCapture(e.pointerId)
              )
                draw({ ...draft, points: [...draft.points, point(e)] })
            }}
            onPointerUp={(e) => {
              if (finger.current?.id === e.pointerId) {
                if (finger.current.tap && penPointer.current === null)
                  onFingerTap?.()
                finger.current = null
              }
              if (drawing.current !== e.pointerId) return
              drawing.current = null
              if (penPointer.current === e.pointerId) penPointer.current = null
              if (draft) change([...strokes, draft])
              draw(null)
            }}
            onLostPointerCapture={(e) => {
              if (finger.current?.id === e.pointerId) finger.current = null
              if (drawing.current === e.pointerId) {
                drawing.current = null
                draw(null)
              }
              if (penPointer.current === e.pointerId) penPointer.current = null
            }}
          >
            {[
              ...strokes.filter((s) => s.anchor === anchor),
              ...(draft ? [draft] : []),
            ].map((s, i) => (
              <svg
                key={i}
                width="100%"
                height="100%"
                viewBox="0 0 1 1"
                preserveAspectRatio="none"
              >
                <polyline
                  points={s.points.map((p) => p.join(',')).join(' ')}
                  fill="none"
                  stroke={s.tool === 'pen' ? '#5349ca' : '#ffc842'}
                  opacity={s.tool === 'pen' ? 1 : 0.5}
                  strokeWidth={s.tool === 'pen' ? 2 : 11}
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              </svg>
            ))}
          </svg>
        )}
      </div>
    </div>
  )
}
