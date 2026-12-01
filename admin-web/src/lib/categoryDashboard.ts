import type { ServiceCategory } from "./marketplace";

export type CategoryDashboardCounts = Record<
  string,
  { providers: number | null; bookings: number | null }
>;

type ProviderCategoryRow = { category_ids: string[] | null };
type BookingCategoryRow = { category_id: string };

type CategoryDashboardLoaders = {
  loadCategories: () => Promise<ServiceCategory[]>;
  loadProviderRows: () => Promise<ProviderCategoryRow[]>;
  loadBookingRows: () => Promise<BookingCategoryRow[]>;
  onCategoriesLoaded: (categories: ServiceCategory[]) => void;
  onCategoryError: (error: unknown) => void;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unexpected error.";
}

export async function loadServiceCategoryDashboard({
  loadCategories,
  loadProviderRows,
  loadBookingRows,
  onCategoriesLoaded,
  onCategoryError,
}: CategoryDashboardLoaders): Promise<{
  counts: CategoryDashboardCounts;
  statisticsWarnings: string[];
}> {
  const providerRowsPromise = Promise.resolve().then(loadProviderRows);
  const bookingRowsPromise = Promise.resolve().then(loadBookingRows);
  let categories: ServiceCategory[] | null = null;

  try {
    categories = await loadCategories();
    onCategoriesLoaded(categories);
  } catch (error) {
    onCategoryError(error);
  }

  const [providerResult, bookingResult] = await Promise.allSettled([
    providerRowsPromise,
    bookingRowsPromise,
  ]);
  if (!categories) {
    return { counts: {}, statisticsWarnings: [] };
  }

  const counts: CategoryDashboardCounts = Object.fromEntries(
    categories.map((category) => [
      category.id,
      { providers: null, bookings: null },
    ]),
  );
  const statisticsWarnings: string[] = [];

  if (providerResult.status === "fulfilled") {
    for (const row of providerResult.value) {
      for (const categoryId of row.category_ids ?? []) {
        if (counts[categoryId]) {
          counts[categoryId].providers = (counts[categoryId].providers ?? 0) + 1;
        }
      }
    }
    for (const category of categories) {
      counts[category.id].providers ??= 0;
    }
  } else {
    statisticsWarnings.push(
      `Provider statistics could not be loaded: ${errorMessage(providerResult.reason)}`,
    );
  }

  if (bookingResult.status === "fulfilled") {
    for (const row of bookingResult.value) {
      if (counts[row.category_id]) {
        counts[row.category_id].bookings =
          (counts[row.category_id].bookings ?? 0) + 1;
      }
    }
    for (const category of categories) {
      counts[category.id].bookings ??= 0;
    }
  } else {
    statisticsWarnings.push(
      `Booking statistics could not be loaded: ${errorMessage(bookingResult.reason)}`,
    );
  }

  return { counts, statisticsWarnings };
}
