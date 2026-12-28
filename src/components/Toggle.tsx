export function Toggle({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      className={'chip ' + (active ? 'selected' : '')}
      onClick={onClick}
    >
      {children}
    </button>
  )
}
