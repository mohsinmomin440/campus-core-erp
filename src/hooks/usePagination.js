import { useCallback, useState } from 'react';
import { DEFAULT_PAGE_SIZE } from '@/utils/constants';

export function usePagination(initialPageSize = DEFAULT_PAGE_SIZE) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);

  const resetPage = useCallback(() => setPage(1), []);

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  return {
    page,
    pageSize,
    from,
    to,
    setPage,
    setPageSize: (size) => {
      setPageSize(size);
      setPage(1);
    },
    resetPage,
  };
}
