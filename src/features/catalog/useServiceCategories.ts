import { useEffect, useState } from "react";
import { demoCategories } from "../../data/customer-demo";
import type { ServiceCategory } from "../../types/customer";
import { getFriendlyBackendError } from "../../utils/backend-error";
import { loadServiceCategories } from "./catalogService";

export function useServiceCategories(useDemoFallback = false) {
  const [categories, setCategories] = useState<ServiceCategory[]>(
    useDemoFallback ? demoCategories : [],
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    loadServiceCategories()
      .then((result) => {
        if (active) {
          setCategories(result);
          setError("");
        }
      })
      .catch((loadError: unknown) => {
        if (!active) return;
        if (!useDemoFallback) setCategories([]);
        setError(
          loadError instanceof Error
            ? loadError.message
            : getFriendlyBackendError(
                loadError,
                "Could not load service categories.",
              ),
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [useDemoFallback]);

  return { categories, loading, error };
}
