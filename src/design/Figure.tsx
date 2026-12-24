/** A figure whose signs settle one after the other, and where only the sign that changes moves. The value shown is always the true one. */
export const Figure = ({ children }: { children: string }) => <span className="figure" role="img" aria-label={children}>{[...children].map((c, i) => <i key={`${i}${c}`} style={{ '--c': i } as React.CSSProperties}>{c}</i>)}</span>;
