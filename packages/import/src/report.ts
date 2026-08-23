/**
 * What the import did not carry.
 *
 * A silent lossy import is worse than a loud one: the person doing it knows
 * their deck and can judge whether a missing thing matters, but only if they
 * are told. Every rule that approximates or drops something records it here.
 */

export type Severity = 'lost' | 'approximated' | 'note';

export interface ImportFinding {
  severity: Severity;
  /** Zero-based; omitted for findings about the deck as a whole. */
  slideIndex?: number;
  message: string;
}

export class Report {
  private readonly findings: ImportFinding[] = [];

  add(severity: Severity, message: string, slideIndex?: number): void {
    this.findings.push({ severity, message, ...(slideIndex === undefined ? null : { slideIndex }) });
  }

  /**
   * Collapses findings that repeat across slides — "the footer caption became
   * literal text" on 109 slides is one fact, not 109 of them.
   */
  summarise(): ImportFinding[] {
    const counts = new Map<string, { finding: ImportFinding; count: number }>();

    for (const finding of this.findings) {
      const key = `${finding.severity}:${finding.message}`;
      const existing = counts.get(key);
      if (existing) existing.count += 1;
      else counts.set(key, { finding, count: 1 });
    }

    const order: Record<Severity, number> = { lost: 0, approximated: 1, note: 2 };

    return [...counts.values()]
      .map(({ finding, count }) =>
        count === 1 ? finding : { ...finding, slideIndex: undefined, message: `${finding.message} (${count} slides)` },
      )
      .sort((a, b) => order[a.severity] - order[b.severity]);
  }

  get length(): number {
    return this.findings.length;
  }
}
