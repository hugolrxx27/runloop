/** RUNLOOP trophy: a cup whose handles are two loops. level 0 to 4 sets the metal. An unearned one is only an outline. */
export function Trophy({ level, mark, won, size = 64, shine = false }: { level: number; mark: string; won: boolean; size?: number; shine?: boolean }) {
  return (
    <svg className={`trophy m${level + 1} ${won ? 'won-cup' : ''} ${shine ? 'shine' : ''}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <path className="ear" d="M17 14C6 11 3 27 19 31M47 14c11-3 14 13-2 17" />
      <path className="cup" d="M15 8h34v13c0 11-6 19-17 19S15 32 15 21z" />
      <path className="lit" d="M19 8h6v29c-4-3-6-9-6-16z" />
      <path className="foot" d="M29 40h6v7h-6zM22 47h20l3 8H19z" />
      <text x="32" y={mark.length > 3 ? 27 : 28.5} fontSize={mark.length > 3 ? 12 : mark.length > 2 ? 15 : 19} textAnchor="middle">{mark}</text>
    </svg>
  );
}
