import type { ServiceProvider } from "../../types/customer";

export type ProviderRatingRecord = {
  provider_id: string;
  rating: number;
};

export function selectPublicProviders(
  isAuthenticatedCustomer: boolean,
  demoProviders: ServiceProvider[],
  publishedProviders: ServiceProvider[],
): ServiceProvider[] {
  return isAuthenticatedCustomer ? publishedProviders : demoProviders;
}

export function applyProviderRatings(
  providers: ServiceProvider[],
  reviews: ProviderRatingRecord[],
): ServiceProvider[] {
  const summaries = new Map<string, { total: number; count: number }>();
  for (const review of reviews) {
    const summary = summaries.get(review.provider_id) ?? { total: 0, count: 0 };
    summary.total += review.rating;
    summary.count += 1;
    summaries.set(review.provider_id, summary);
  }

  return providers.map((provider) => {
    const summary = summaries.get(provider.id);
    if (!summary) return provider;
    return {
      ...provider,
      rating: summary.total / summary.count,
      reviewCount: summary.count,
    };
  });
}
