import { useCallback, useEffect, useState } from 'react';
import type { IAdminOrderDetailDto } from '@thehomez/shared-types';
import { orderClient } from '../api/order-client.js';

export interface UseOrderDetailOptions {
  enabled?: boolean;
}

export function useOrderDetail(
  orderId: string,
  { enabled = true }: UseOrderDetailOptions = {},
) {
  const [order, setOrder] = useState<IAdminOrderDetailDto | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState<number>(0);

  const retry = useCallback(() => {
    setAttempt((prev) => prev + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !orderId) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setError(null);

    orderClient
      .getOrderById(orderId, { signal: controller.signal })
      .then((data: IAdminOrderDetailDto) => {
        if (!controller.signal.aborted) {
          setOrder(data);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setOrder(null);
          setError(err);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => {
      controller.abort();
    };
  }, [orderId, enabled, attempt]);

  return {
    order,
    loading,
    error,
    retry,
    setOrder,
    refetch: retry,
  };
}
