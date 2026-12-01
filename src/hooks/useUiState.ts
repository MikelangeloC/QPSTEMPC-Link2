import { useCallback, useEffect, useState } from 'react';

/**
 * Debounces rapidly changing values (such as search input text) so network
 * requests fire only after the user pauses typing.
 */
export function useDebouncedValue<T>(value: T, delayMs = 250): T {
  const [debounced, setDebounced] = useState<T>(value);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebounced(value);
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);

  return debounced;
}

/**
 * Synchronizes a string state value with a URL query parameter using
 * history.replaceState so refreshing or sharing links preserves filters,
 * tabs, and pagination without polluting browser back history.
 */
export function useUrlQueryState(
  paramKey: string,
  defaultValue = ''
): [string, (next: string) => void] {
  const [value, setValue] = useState<string>(() => {
    if (typeof window === 'undefined') return defaultValue;
    const params = new URLSearchParams(window.location.search);
    return params.get(paramKey) ?? defaultValue;
  });

  const update = useCallback(
    (next: string) => {
      setValue(next);
      if (typeof window === 'undefined') return;
      const url = new URL(window.location.href);
      if (!next || next === defaultValue) {
        url.searchParams.delete(paramKey);
      } else {
        url.searchParams.set(paramKey, next);
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (nextUrl !== currentUrl) {
        window.history.replaceState(null, '', nextUrl);
      }
    },
    [paramKey, defaultValue]
  );

  return [value, update];
}

/**
 * Synchronizes a 0-based page index with a 1-based `?page=N` query param.
 */
export function useUrlPageState(paramKey = 'page'): [number, (next: number) => void] {
  const [raw, setRaw] = useUrlQueryState(paramKey, '1');
  const parsed = Number.parseInt(raw, 10);
  const page = Number.isFinite(parsed) && parsed > 0 ? parsed - 1 : 0;

  const setPage = useCallback(
    (next: number) => {
      const safe = Math.max(0, Math.floor(next));
      setRaw(safe === 0 ? '1' : String(safe + 1));
    },
    [setRaw]
  );

  return [page, setPage];
}
