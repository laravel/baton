/**
 * How a table shows one kind of item: a header per column, and that item's cell in each. `row`
 * returns every cell, the id's included, so the two always line up.
 */
export type Columns<T> = { headers: readonly string[]; row: (item: T) => readonly string[] }
