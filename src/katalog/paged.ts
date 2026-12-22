// A list read a page at a time after a cursor, with "show more": no React, so
// `npm test` runs it under node as it is.
//
// - A list is of one question (its key: the filters and the order). Another
//   question starts from the top, and an answer to an earlier one is dropped:
//   two lists are never mixed. The rows on the screen stay until the new ones
//   are there.
// - One read at a time. "show more" adds the next page; a row the list has
//   already is not added a second time.
// - A refresh reads as many rows again as are shown, from the top, and puts
//   them in place at once: nobody is thrown back to the first page.
// - A page that fails leaves the rows, and can be asked for again.

/** The rows of a page. */
export const PAGE_ROWS = 50;
/** The most katalog-manager answers at once. */
export const PAGE_MOST = 200;

export interface Ask {
  first: number;
  after: string | null;
}

export interface Page<R> {
  rows: readonly R[];
  /** how many the question matches in all; null where the server can't say */
  total: number | null;
  nextCursor: string | null;
  /** how many there are with nothing filtered, where this read asked */
  all?: number | null;
}

export type ReadPage<R> = (ask: Ask) => Promise<Page<R>>;

export interface Paged<R> {
  /** the question asked for */
  want: string | null;
  /** the question the rows, or the failure to read them, are of */
  of: string | null;
  rows: readonly R[];
  total: number | null;
  all: number | null;
  next: string | null;
  /** whether the rows were read: false while there is only a failure */
  read: boolean;
  reading: 'first' | 'more' | 'refresh' | null;
  /** "show more" was pressed and its page isn't there yet */
  moreAsked: boolean;
  /** the read from the top that failed */
  error: string | null;
  /** the next page that failed */
  moreError: string | null;
}

function nothing<R>(): Paged<R> {
  return {
    want: null,
    of: null,
    rows: new Array<R>(),
    total: null,
    all: null,
    next: null,
    read: false,
    reading: null,
    moreAsked: false,
    error: null,
    moreError: null,
  };
}

export class PagedList<R> {
  private state = nothing<R>();
  private listeners = new Set<() => void>();
  private reader: ReadPage<R> | null = null;
  // counts the questions: an answer to an earlier one is dropped
  private gen = 0;
  private refreshAsked = false;
  // rows a refresh reads beyond those shown: a "show more" whose cursor the
  // server refused is made this way
  private extra = 0;
  private readonly idOf: (row: R) => string;
  private readonly refused: (e: unknown) => boolean;

  /** refused: the server won't take the cursor, so the list is read from the top. */
  constructor(idOf: (row: R) => string, refused: (e: unknown) => boolean = () => false) {
    this.idOf = idOf;
    this.refused = refused;
  }

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  snapshot = (): Paged<R> => this.state;

  /** Reads the question's first page. */
  show(key: string, reader: ReadPage<R>): void {
    this.gen++;
    this.reader = reader;
    this.refreshAsked = false;
    this.extra = 0;
    this.set({ want: key, reading: 'first', moreAsked: false, error: null, moreError: null });
    void this.run('first', this.gen);
  }

  /** The next page, of the rows shown: none while another question is being read. */
  more(): void {
    const s = this.state;
    if (s.of !== s.want || !s.next || s.moreAsked) return;
    this.set({ moreAsked: true, moreError: null });
    // a refresh under way is read first: its cursor is the one to go on from
    if (!s.reading) this.start('more');
  }

  /** The rows shown, read again. */
  refresh(): void {
    if (!this.reader) return;
    if (this.state.reading) this.refreshAsked = true;
    else this.start('refresh');
  }

  /** Drops what is on its way. */
  stop(): void {
    this.gen++;
    this.reader = null;
    this.set({ reading: null, moreAsked: false });
  }

  private start(how: 'more' | 'refresh'): void {
    this.set({ reading: how });
    void this.run(how, this.gen);
  }

  private async run(how: 'first' | 'more' | 'refresh', gen: number): Promise<void> {
    const reader = this.reader!;
    const key = this.state.want;
    try {
      if (how === 'first') {
        const p = await reader({ first: PAGE_ROWS, after: null });
        if (gen !== this.gen) return;
        this.set({ of: key, rows: this.added([], p.rows), total: p.total, all: p.all ?? null, next: p.nextCursor, read: true });
      } else if (how === 'more') {
        const p = await reader({ first: PAGE_ROWS, after: this.state.next });
        if (gen !== this.gen) return;
        this.set({ rows: this.added(this.state.rows, p.rows), total: p.total, next: p.nextCursor, moreAsked: false });
      } else {
        const want = Math.max(PAGE_ROWS, this.state.rows.length + this.extra);
        this.extra = 0;
        let rows: readonly R[] = [];
        let { total, all } = this.state;
        let after: string | null = null;
        for (;;) {
          const p: Page<R> = await reader({ first: Math.min(PAGE_MOST, want - rows.length), after });
          if (gen !== this.gen) return;
          const got = this.added(rows, p.rows);
          const grew = got.length > rows.length;
          rows = got;
          total = p.total;
          if (p.all !== undefined) all = p.all;
          after = p.nextCursor;
          if (!after || !grew || rows.length >= want) break;
        }
        this.set({ of: key, rows, total, all, next: after, read: true, error: null, moreError: null });
      }
    } catch (e) {
      if (gen !== this.gen) return;
      const message = e instanceof Error ? e.message : String(e);
      if (how === 'first') {
        // the rows of the question before are not this one's: they go
        this.set({ of: key, rows: [], total: null, all: null, next: null, read: false, error: message });
      } else if (how === 'refresh') {
        this.set({ error: message });
      } else if (this.refused(e)) {
        this.extra = PAGE_ROWS;
        this.refreshAsked = true;
        this.set({ moreAsked: false });
      } else {
        this.set({ moreAsked: false, moreError: message });
      }
    }
    this.done();
  }

  // what waited for the read that just ended: "show more" first
  private done(): void {
    this.set({ reading: null });
    if (this.state.moreAsked) {
      if (this.state.next) this.start('more');
      else this.set({ moreAsked: false });
    }
    if (!this.state.reading && this.refreshAsked) {
      this.refreshAsked = false;
      this.start('refresh');
    }
  }

  // added is the list with the page's rows after it, each once.
  private added(list: readonly R[], page: readonly R[]): readonly R[] {
    const have = new Set(list.map(this.idOf));
    const out = [...list];
    for (const row of page) {
      const id = this.idOf(row);
      if (!have.has(id)) {
        have.add(id);
        out.push(row);
      }
    }
    return out;
  }

  private set(change: Partial<Paged<R>>): void {
    this.state = { ...this.state, ...change };
    for (const fn of this.listeners) fn();
  }
}
