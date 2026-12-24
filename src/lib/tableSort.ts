import { useMemo, useState } from 'react';

export interface SortState<K extends string = string> {
  key: K;
  dir: 'asc' | 'desc';
}

/** Pure, stable sort used by useTableSort (and directly unit-testable). */
export function sortRows<T, K extends string>(
  rows: T[],
  sort: SortState<K> | null,
  getters: Record<K, (row: T) => string | number>
): T[] {
  if (!sort) return rows;
  const getter = getters[sort.key];
  if (!getter) return rows;
  return [...rows].sort((a, b) => {
    const av = getter(a);
    const bv = getter(b);
    let cmp: number;
    if (typeof av === 'number' && typeof bv === 'number') {
      cmp = av - bv;
    } else {
      cmp = String(av ?? '').localeCompare(String(bv ?? ''), undefined, { numeric: true, sensitivity: 'base' });
    }
    return sort.dir === 'asc' ? cmp : -cmp;
  });
}

/**
 * Reusable client-side table sorting with stable, module-level key getters.
 * Clicking a column cycles asc -> desc -> none (original order).
 */
export function useTableSort<T, K extends string>(
  rows: T[],
  getters: Record<K, (row: T) => string | number>
) {
  const [sort, setSort] = useState<SortState<K> | null>(null);

  const sorted = useMemo(() => sortRows(rows, sort, getters), [rows, sort, getters]);

  const sortBy = (key: K) =>
    setSort(prev =>
      !prev || prev.key !== key
        ? { key, dir: 'asc' }
        : prev.dir === 'asc'
          ? { key, dir: 'desc' }
          : null
    );

  const indicator = (key: K) => (!sort || sort.key !== key ? '↕' : sort.dir === 'asc' ? '↑' : '↓');
  const ariaSort = (key: K): 'ascending' | 'descending' | 'none' =>
    !sort || sort.key !== key ? 'none' : sort.dir === 'asc' ? 'ascending' : 'descending';

  return { sorted, sortBy, indicator, ariaSort };
}
