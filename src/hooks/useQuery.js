import { useEffect, useState, useRef, useCallback } from 'react';

// Simple in-memory cache for React Query-like behavior
const cache = new Map();
const cacheTimeouts = new Map();

const DEFAULT_CACHE_TIME = 5 * 60 * 1000; // 5 minutes
const DEFAULT_STALE_TIME = 0;

export function useQuery(queryKey, fetchFn, options = {}) {
  const {
    enabled = true,
    staleTime = DEFAULT_STALE_TIME,
    cacheTime = DEFAULT_CACHE_TIME,
    refetchOnMount = false,
    refetchOnWindowFocus = false,
  } = options;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState(null);
  const isMounted = useRef(true);
  const fetchAbortController = useRef(null);

  const cacheKey = Array.isArray(queryKey) ? queryKey.join(',') : queryKey;

  const fetchData = useCallback(async () => {
    // Check cache first
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < staleTime) {
      setData(cached.data);
      setLoading(false);
      setError(null);
      return cached.data;
    }

    if (!enabled) {
      setLoading(false);
      return null;
    }

    // Abort previous fetch
    if (fetchAbortController.current) {
      fetchAbortController.current.abort();
    }
    fetchAbortController.current = new AbortController();

    setLoading(true);
    setError(null);

    try {
      const result = await fetchFn({ signal: fetchAbortController.current.signal });

      if (!isMounted.current) return null;

      // Cache the result
      cache.set(cacheKey, {
        data: result,
        timestamp: Date.now(),
      });

      // Set cache timeout to clean up
      const timeoutId = setTimeout(() => {
        cache.delete(cacheKey);
        cacheTimeouts.delete(cacheKey);
      }, cacheTime);
      cacheTimeouts.set(cacheKey, timeoutId);

      setData(result);
      setLoading(false);
      return result;
    } catch (err) {
      if (err.name === 'AbortError') return null;

      if (!isMounted.current) return null;

      setError(err);
      setLoading(false);
      throw err;
    }
  }, [queryKey, fetchFn, enabled, staleTime, cacheTime]);

  useEffect(() => {
    if (refetchOnMount || !cache.has(cacheKey) || Date.now() - (cache.get(cacheKey)?.timestamp || 0) >= staleTime) {
      fetchData();
    }

    return () => {
      isMounted.current = false;
      if (fetchAbortController.current) {
        fetchAbortController.current.abort();
      }
    };
  }, [fetchData, refetchOnMount, staleTime, cacheTime]);

  const refetch = useCallback(() => {
    // Clear cache and refetch
    cache.delete(cacheKey);
    cacheTimeouts.get(cacheKey)?. clearTimeout();
    return fetchData();
  }, [cacheKey, fetchData]);

  return { data, loading, error, refetch, isEmpty: data && Object.keys(data).length === 0 };
}

// Invalidate a cached query
export function invalidateQuery(queryKey) {
  const cacheKey = Array.isArray(queryKey) ? queryKey.join(',') : queryKey;
  cache.delete(cacheKey);
  cacheTimeouts.get(cacheKey)?. clearTimeout();
  cacheTimeouts.delete(cacheKey);
}

// Clear all cached queries
export function clearCache() {
  cache.forEach((_, key) => {
    cache.delete(key);
    cacheTimeouts.get(key)?. clearTimeout();
    cacheTimeouts.delete(key);
  });
}

// Preload data into cache
export function setQueryData(queryKey, data) {
  const cacheKey = Array.isArray(queryKey) ? queryKey.join(',') : queryKey;
  cache.set(cacheKey, {
    data,
    timestamp: Date.now(),
  });
}