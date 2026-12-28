// Orthographic projection keeps all covers, page edges and the pencil aligned.
export function Books() {
  const project = (x: number, y: number, z: number) => [
    163 + x * 0.91 - y * 0.75,
    150 + x * 0.35 + y * 0.45 - z,
  ]
  const pts = (points: number[][]) =>
    points.map(([x, y, z]) => project(x, y, z).join(',')).join(' ')
  const poly = (a: number[][], c: string) => (
    <polygon points={pts(a)} fill={c} />
  )
  const slab = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colors: string[],
  ) => (
    <g>
      {poly(
        [
          [x, y, z + d],
          [x + w, y, z + d],
          [x + w, y + h, z + d],
          [x, y + h, z + d],
        ],
        colors[0],
      )}
      {poly(
        [
          [x, y + h, z],
          [x + w, y + h, z],
          [x + w, y + h, z + d],
          [x, y + h, z + d],
        ],
        colors[1],
      )}
      {poly(
        [
          [x + w, y, z],
          [x + w, y + h, z],
          [x + w, y + h, z + d],
          [x + w, y, z + d],
        ],
        colors[2],
      )}
    </g>
  )
  const book = (x: number, y: number, z: number, c: string[]) => (
    <g>
      {slab(x, y, z, 115, 78, 4, c)}
      {slab(x + 2, y + 1, z + 4, 110, 75, 16, [
        '#ebe8f3',
        '#ddd9e8',
        '#f3f1f8',
      ])}
      {[8, 11, 15].map((d) => (
        <polyline
          key={d}
          points={pts([
            [x + 2, y + 76, z + d],
            [x + 112, y + 76, z + d],
            [x + 112, y + 1, z + d],
          ])}
          fill="none"
          stroke="#c5c1d7"
          strokeWidth=".9"
        />
      ))}
      {slab(x, y, z + 20, 115, 78, 4, c)}
    </g>
  )
  return (
    <svg className="books" viewBox="0 0 340 223" aria-hidden="true">
      <ellipse
        cx="175"
        cy="190"
        rx="104"
        ry="17"
        fill="#282789"
        opacity=".28"
      />
      {book(-35, -7, 0, ['#a4a0ff', '#7871d5', '#918ae6'])}
      {book(-30, -16, 26, ['#9bdbce', '#6eafa6', '#88c7bb'])}
      {book(-43, -10, 53, ['#f5f1ff', '#c7bfe7', '#d5cdef'])}
      {poly(
        [
          [-31, -10, 77],
          [-24, -10, 77],
          [-24, 68, 77],
          [-31, 68, 77],
        ],
        '#c4bae4',
      )}
      {poly(
        [
          [-12, 54, 77],
          [1, 54, 77],
          [1, 69, 77],
          [1, 69, 62],
          [-5, 69, 66],
          [-12, 69, 62],
        ],
        '#ffb779',
      )}
      {[0, 1, 2].map((n) => (
        <g key={n}>
          {slab(-6, -1 + n * 7, 77, n === 0 ? 40 : 27, 2, 0, [
            '#b7abc9',
            '',
            '',
          ])}
        </g>
      ))}
      <g transform="translate(195 58) rotate(-23)">
        <path fill="#fcc78b" d="M-43 -4H42V4H-43L-56 0Z" />
        <path fill="#efaa63" d="M-43 0H42V4H-43Z" />
        <path fill="#fbdfb4" d="M-43 -4v8l-13-4Z" />
        <path fill="#514b75" d="m-52 -1.3-4 1.3 4 1.3Z" />
        <path fill="#e896a8" d="M38 -4h8q4 4 0 8h-8Z" />
        <path fill="#ddd6ed" d="M35 -4h5v8h-5Z" />
      </g>
      {[
        [64, 76],
        [285, 134],
        [116, 30],
      ].map(([x, y]) => (
        <path
          key={x}
          transform={`translate(${x} ${y})`}
          fill="#d4ceff"
          d="M0 -5Q1 -1 5 0Q1 1 0 5Q-1 1 -5 0Q-1 -1 0 -5"
        />
      ))}
    </svg>
  )
}
