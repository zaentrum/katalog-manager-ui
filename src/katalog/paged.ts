// A list read a page at a time after a cursor, with "show more": no React, so
// `npm test` runs it under node as it is.
//
// - A list is of one question (its key: the filters and the order). Another
//   question starts from the top, and an answer to an earlier one is dropped:
//   two lists are never mixed. The rows on the screen stay until the new ones
//   are there.
// - One read at a time. "show more" adds the next page; a row the list has
//   already is not added a second time.
// - A refresh reads the rows shown again from the top, on until the last of
//   them is in the list, and puts them in place at once: nobody is thrown back
//   to the first page or loses their place. One re-read runs and at most one
//   waits.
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
  private readonly reread: () => void;

  /** refused: the server won't take the cursor, so the list is read from the
   *  top. reread: called as each re-read starts, for what is read with it, so
   *  a burst of events asks that no oftener than the rows. */
  constructor(idOf: (row: R) => string, refused: (e: unknown) => boolean = () => false, reread: () => void = () => {}) {
    this.idOf = idOf;
    this.refused = refused;
    this.reread = reread;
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

  /** A list the admin comes back to: the rows that were shown stand at once,
   *  and are read again in place. */
  restore(key: string, reader: ReadPage<R>, kept: Pick<Paged<R>, 'rows' | 'total' | 'all' | 'next'>): void {
    this.gen++;
    this.reader = reader;
    this.refreshAsked = false;
    this.extra = 0;
    this.set({ want: key, of: key, rows: kept.rows, total: kept.total, all: kept.all, next: kept.next, read: true, moreAsked: false, error: null, moreError: null });
    this.start('refresh');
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
    if (how === 'refresh') this.reread();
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
      } else if (!(await this.again(reader, key, gen))) {
        return;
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

  // Reads the rows shown again, from the top: as many as are shown, and on
  // until the last of them is in the list again, so the place stays. At most
  // a server's page beyond what was shown is read; further than that the
  // rows stay as they are and only the count is new. false: the question
  // changed meanwhile.
  private async again(reader: ReadPage<R>, key: string | null, gen: number): Promise<boolean> {
    const before = this.state.rows.map(this.idOf);
    const shown = new Set(before);
    const want = Math.max(PAGE_ROWS, before.length + this.extra);
    const most = Math.max(want, before.length + PAGE_MOST);
    // after a refused cursor the next rows have to come
    const forced = this.extra > 0;
    this.extra = 0;
    let rows: readonly R[] = [];
    let { total, all } = this.state;
    let after: string | null = null;
    // where each page read ends, and the cursor after it
    const ends: { length: number; after: string | null }[] = [];
    let beyond = 0;
    let passed = false;
    for (;;) {
      let first = want - rows.length;
      if (first <= 0) {
        // first the rows still missing; once rows that weren't shown follow
        // the last one found, a page
        const missing = before.length - rows.filter((r) => shown.has(this.idOf(r))).length;
        first = beyond++ > 0 && passed ? PAGE_ROWS : Math.max(1, missing);
      }
      const p: Page<R> = await reader({ first: Math.min(PAGE_MOST, first, most - rows.length), after });
      if (gen !== this.gen) return false;
      const got = this.added(rows, p.rows);
      const grew = got.length > rows.length;
      rows = got;
      total = p.total;
      if (p.all !== undefined) all = p.all;
      after = p.nextCursor;
      ends.push({ length: rows.length, after });
      const over = !after || !grew;
      if (!over && rows.length < want) continue;
      const { at, others } = this.lastShown(before, rows);
      passed = others > 0;
      // the last row shown; or, once a page of other rows follows the one
      // before it, or the list ends, that one: the last is gone
      const found = before.length === 0 || (at >= 0 && (this.idOf(rows[at]) === before[before.length - 1] || others >= PAGE_ROWS));
      if (!found && !over) {
        if (rows.length < most) continue;
        // a list without a count is an older server's, with no cursor to go
        // on from: it isn't one to keep
        if (!forced && this.state.total !== null) {
          this.set({ total, all, error: null, moreError: null });
          return true;
        }
      }
      const length = Math.max(want, at + 1);
      const end = ends.find((e) => e.length >= length) ?? ends[ends.length - 1];
      this.set({ of: key, rows: rows.slice(0, end.length), total, all, next: end.after, read: true, error: null, moreError: null });
      return true;
    }
  }

  // the row furthest down the rows shown before that is in rows: where it is
  // now, and how many rows that weren't shown follow it
  private lastShown(before: readonly string[], rows: readonly R[]): { at: number; others: number } {
    const places = new Map(rows.map((r, i) => [this.idOf(r), i]));
    let at = -1;
    for (let i = before.length - 1; i >= 0 && at < 0; i--) at = places.get(before[i]) ?? -1;
    if (at < 0) return { at, others: 0 };
    const shown = new Set(before);
    return { at, others: rows.slice(at + 1).filter((r) => !shown.has(this.idOf(r))).length };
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
