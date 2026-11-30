import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ParentOrderStatus,
  PaymentStatus,
  IAdminOrderListItemDto,
} from '@thehomez/shared-types';
import { orderClient, type OrderListQuery } from '../api/order-client.js';

export interface UseOrderDirectoryOptions {
  initialLimit?: number;
  debounceMs?: number;
  enabled?: boolean;
}

export type OrderSortField = 'createdAt' | 'grandTotalPaise' | 'orderNumber';
export type OrderSortDirection = 'asc' | 'desc';

export function useOrderDirectory({
  initialLimit = 20,
  debounceMs = 300,
  enabled = true,
}: UseOrderDirectoryOptions = {}) {
  // Filter & Query States
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedSearch, setDebouncedSearch] = useState<string>('');
  const [orderStatus, setOrderStatus] = useState<ParentOrderStatus | undefined>(undefined);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | undefined>(undefined);
  const [partnerId, setPartnerId] = useState<string | undefined>(undefined);
  const [dateFrom, setDateFrom] = useState<string | undefined>(undefined);
  const [dateTo, setDateTo] = useState<string | undefined>(undefined);
  const [sortBy, setSortBy] = useState<OrderSortField>('createdAt');
  const [sortOrder, setSortOrder] = useState<OrderSortDirection>('desc');
  const [page, setPage] = useState<number>(1);
  const [limit, setLimit] = useState<number>(initialLimit);

  // Result States
  const [items, setItems] = useState<IAdminOrderListItemDto[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [hasNextPage, setHasNextPage] = useState<boolean>(false);
  const [hasPrevPage, setHasPrevPage] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState<number>(0);

  // Request race condition & cancellation tracker
  const requestIdRef = useRef<number>(0);

  // Debounce search input
  useEffect(() => {
    const handler = setTimeout(() => {
      const trimmed = searchInput.trim();
      setDebouncedSearch((prev) => {
        if (prev !== trimmed) {
          setPage(1);
          return trimmed;
        }
        return prev;
      });
    }, debounceMs);

    return () => clearTimeout(handler);
  }, [searchInput, debounceMs]);

  // Immediate search apply (e.g. on Enter or clear)
  const applySearchImmediately = useCallback((value: string) => {
    const trimmed = value.trim();
    setSearchInput(value);
    setDebouncedSearch(trimmed);
    setPage(1);
  }, []);

  const handleOrderStatusChange = useCallback((newStatus?: ParentOrderStatus) => {
    setOrderStatus(newStatus);
    setPage(1);
  }, []);

  const handlePaymentStatusChange = useCallback((newStatus?: PaymentStatus) => {
    setPaymentStatus(newStatus);
    setPage(1);
  }, []);

  const handlePartnerIdChange = useCallback((newPartnerId?: string) => {
    setPartnerId(newPartnerId);
    setPage(1);
  }, []);

  const handleDateRangeChange = useCallback((from?: string, to?: string) => {
    setDateFrom(from);
    setDateTo(to);
    setPage(1);
  }, []);

  const handleSortChange = useCallback((field: OrderSortField, direction: OrderSortDirection) => {
    setSortBy(field);
    setSortOrder(direction);
  }, []);

  const handlePaginationChange = useCallback(
    (newPage: number, newLimit?: number) => {
      setPage(newPage);
      if (newLimit && newLimit !== limit) {
        setLimit(newLimit);
      }
    },
    [limit],
  );

  const clearAllFilters = useCallback(() => {
    setSearchInput('');
    setDebouncedSearch('');
    setOrderStatus(undefined);
    setPaymentStatus(undefined);
    setPartnerId(undefined);
    setDateFrom(undefined);
    setDateTo(undefined);
    setPage(1);
  }, []);

  const hasActiveFilters = Boolean(
    searchInput.trim() ||
      orderStatus ||
      paymentStatus ||
      partnerId ||
      dateFrom ||
      dateTo,
  );

  // Fetch logic
  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return;
    }

    const currentRequestId = ++requestIdRef.current;
    const abortController = new AbortController();

    async function executeFetch() {
      setLoading(true);
      setError(null);

      try {
        const query: OrderListQuery = {
          page,
          limit,
          sortBy,
          sortOrder,
          search: debouncedSearch || undefined,
          orderStatus,
          paymentStatus,
          partnerId,
          dateFrom,
          dateTo,
          signal: abortController.signal,
        };

        const response = await orderClient.listOrders(query);

        if (currentRequestId === requestIdRef.current) {
          setItems(response.items);
          setTotal(response.total);
          setTotalPages(response.totalPages);
          setHasNextPage(response.hasNextPage);
          setHasPrevPage(response.hasPrevPage);
          setLoading(false);
        }
      } catch (err: unknown) {
        if (abortController.signal.aborted) {
          return;
        }
        if (currentRequestId === requestIdRef.current) {
          setError(err);
          setLoading(false);
        }
      }
    }

    executeFetch();

    return () => {
      abortController.abort();
    };
  }, [
    enabled,
    page,
    limit,
    debouncedSearch,
    orderStatus,
    paymentStatus,
    partnerId,
    dateFrom,
    dateTo,
    sortBy,
    sortOrder,
    attempt,
  ]);

  const retry = useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  return {
    searchInput,
    setSearchInput,
    applySearchImmediately,
    orderStatus,
    setOrderStatus: handleOrderStatusChange,
    paymentStatus,
    setPaymentStatus: handlePaymentStatusChange,
    partnerId,
    setPartnerId: handlePartnerIdChange,
    dateFrom,
    dateTo,
    setDateRange: handleDateRangeChange,
    sortBy,
    sortOrder,
    setSorting: handleSortChange,
    page,
    limit,
    setPagination: handlePaginationChange,
    clearAllFilters,
    hasActiveFilters,
    items,
    total,
    totalPages,
    hasNextPage,
    hasPrevPage,
    loading,
    error,
    retry,
  };
}
