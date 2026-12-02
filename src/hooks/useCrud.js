import { useState, useCallback, useEffect } from 'react';
import { useToast } from '@/contexts/ToastContext';

/**
 * Reusable hook to handle Table/List page logic
 * Replaces repetitive useState/useEffect blocks in pages
 */
export function useCrud(service, defaultFilters = {}, searchColumns = []) {
  const toast = useToast();
  const [data, setData] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(0);
  const [pageSize] = useState(15);
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(defaultFilters);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const from = page * pageSize;
      const to = from + pageSize - 1;
      const result = await service.list({
        from,
        to,
        search,
        searchColumns,
        filters,
      });
      setData(result.data);
      setCount(result.count);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, [service, page, pageSize, search, filters, searchColumns, toast]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const remove = async (id) => {
    try {
      await service.remove(id);
      toast.success('Record deleted successfully');
      fetchData();
    } catch (err) {
      toast.error(err.message);
    }
  };

  return {
    data,
    count,
    loading,
    page,
    setPage,
    search,
    setSearch,
    filters,
    setFilters,
    refetch: fetchData,
    remove,
  };
}
