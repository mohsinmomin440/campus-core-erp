import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Hook to prefetch routes based on navigation patterns.
 * Uses link rel="prefetch" to preload likely future destinations.
 */
export function usePrefetchRoutes(prefetchPatterns = []) {
  const location = useLocation();

  useEffect(() => {
    // Clear any existing prefetch links to avoid memory leaks
    const existingLinks = document.querySelectorAll('link[rel="prefetch"]');
    existingLinks.forEach((link) => link.remove());

    // Add prefetch links for likely future destinations
    prefetchPatterns.forEach(([pattern, url]) => {
      if (pattern === 'hover' || pattern === 'focus') {
        // These will be handled by individual link components
        return;
      }

      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = url;
      link.as = 'script';
      document.head.appendChild(link);
    });
  }, [prefetchPatterns, location.pathname]);
}

/**
 * Hook to prefetch a single route on hover
 */
export function usePrefetchOnHover() {
  return (element, url) => {
    if (!url) return;

    const handleMouseEnter = () => {
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.href = url;
      link.as = 'script';
      document.head.appendChild(link);
    };

    element.addEventListener('mouseenter', handleMouseEnter, { once: true });

    // Cleanup on unmount
    return () => {
      element.removeEventListener('mouseenter', handleMouseEnter);
    };
  };
}