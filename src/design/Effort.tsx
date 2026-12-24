/** Three rising bars: how demanding a session is. The words stay beside it for screen readers. */
export const Effort = ({ level }: { level: number }) => <span className="effort" aria-hidden>{[1, 2, 3].map((n) => <i key={n} className={n <= level ? 'on' : ''} />)}</span>;
