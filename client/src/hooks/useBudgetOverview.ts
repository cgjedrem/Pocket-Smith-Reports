import { useCallback, useEffect, useRef, useState } from "react";

import { getBudgetOverview } from "@/api/budget";
import type { BudgetOverviewResponse } from "@/types/budget";

export function useBudgetOverview() {
  const [data, setData] = useState<BudgetOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const generation = useRef(0);

  const load = useCallback(async () => {
    const mine = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      const response = await getBudgetOverview();
      if (mine === generation.current) setData(response);
    } catch {
      if (mine === generation.current) setError("Could not load the budget overview.");
    } finally {
      if (mine === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    return () => {
      generation.current += 1;
    };
  }, [load]);

  return { data, loading, error, retry: load };
}
