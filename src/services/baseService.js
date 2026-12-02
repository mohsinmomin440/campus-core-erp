import { supabase } from '@/lib/supabaseClient';
import { sanitizeErrorMessage } from '@/utils/formatters';

/**
 * Generic Base Service for standard CRUD operations
 * Reduces code duplication across module-specific services
 */
export const createBaseService = (table) => ({
  /**
   * List rows with pagination, search, and filtering
   */
  list: async ({
    from = 0,
    to = 14,
    search = '',
    searchColumns = [],
    filters = {},
    orderBy = 'created_at',
    ascending = false,
    select = '*'
  } = {}) => {
    let query = supabase
      .from(table)
      .select(select, { count: 'exact' })
      .is('deleted_at', null);

    // Apply Filters
    Object.entries(filters).forEach(([key, value]) => {
      if (value) query = query.eq(key, value);
    });

    // Apply Search
    if (search && searchColumns.length > 0) {
      const searchTerms = searchColumns.map(col => `${col}.ilike.%${search}%`).join(',');
      query = query.or(searchTerms);
    }

    // Apply Sorting & Range
    const { data, count, error } = await query
      .order(orderBy, { ascending })
      .range(from, to);

    if (error) throw new Error(sanitizeErrorMessage(error, `Unable to load ${table}.`));
    return { data: data || [], count: count || 0 };
  },

  /**
   * Get a single record by ID
   */
  getById: async (id, select = '*') => {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .eq('id', id)
      .single();

    if (error) throw new Error(sanitizeErrorMessage(error, `Record not found in ${table}.`));
    return data;
  },

  /**
   * Create or Upsert record
   */
  save: async (payload, id = null) => {
    const query = id
      ? supabase.from(table).update(payload).eq('id', id)
      : supabase.from(table).insert(payload);

    const { data, error } = await query.select().single();
    if (error) throw new Error(sanitizeErrorMessage(error, `Failed to save ${table} record.`));
    return data;
  },

  /**
   * Soft Delete record
   */
  remove: async (id) => {
    const { error } = await supabase
      .from(table)
      .update({ deleted_at: new Date().toISOString() })
      .eq('id', id);

    if (error) throw new Error(sanitizeErrorMessage(error, `Failed to delete from ${table}.`));
    return true;
  }
});
