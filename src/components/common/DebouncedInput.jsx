import { useState, useEffect, useRef, useCallback } from 'react';

/**
 * Input component with debounced value updates
 * Reduces unnecessary re-renders and expensive operations
 */
export function DebouncedInput({
  value,
  onChange,
  debounceMs = 300,
  ...props
}) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  const timeoutRef = useRef(null);

  useEffect(() => {
    // Clear existing timeout on each render
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    // Set new timeout
    timeoutRef.current = setTimeout(() => {
      setDebouncedValue(value);
      if (onChange) onChange(value);
    }, debounceMs);

    // Cleanup on unmount or when value changes
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [value, onChange, debounceMs]);

  return <input {...props} value={debouncedValue} onChange={(e) => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (props.onChange) props.onChange(e);
  }} />;
}

/**
 * Custom hook for debounced values
 */
export function useDebounce(value, delay) {
  const [debouncedValue, setDebouncedValue] = useState(value);
  const timeoutRef = useRef(null);

  useEffect(() => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
    }

    timeoutRef.current = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);

    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
      }
    };
  }, [value, delay]);

  return debouncedValue;
}

/**
 * Custom hook for throttling function calls
 */
export function useThrottle(callback, delay) {
  const timeoutRef = useRef(null);
  const lastExecuteRef = useRef(0);

  return useCallback((...args) => {
    const now = Date.now();
    const remainingTime = delay - (now - lastExecuteRef.current);

    if (remainingTime <= 0) {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current);
        timeoutRef.current = null;
      }
      lastExecuteRef.current = now;
      callback(...args);
    } else if (!timeoutRef.current) {
      timeoutRef.current = setTimeout(() => {
        if (timeoutRef.current) {
          clearTimeout(timeoutRef.current);
          timeoutRef.current = null;
        }
        lastExecuteRef.current = Date.now();
        callback(...args);
      }, remainingTime);
    }
  }, [callback, delay]);
}