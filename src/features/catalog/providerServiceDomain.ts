export type ProviderServicePriceDraft = {
  categoryId: string;
  description: string;
  priceAmount: number;
};

export function collectProviderServicePriceDrafts(
  categoryIds: string[],
  prices: Record<string, string>,
  descriptions: Record<string, string>,
): ProviderServicePriceDraft[] {
  const drafts: ProviderServicePriceDraft[] = [];
  for (const categoryId of categoryIds) {
    const value = prices[categoryId]?.trim();
    if (!value) continue;

    const priceAmount = Number(value);
    if (
      !Number.isFinite(priceAmount) ||
      priceAmount < 0 ||
      priceAmount > 9999999999.99
    ) {
      throw new Error(
        "Enter a valid non-negative starting price for each service with a price.",
      );
    }

    drafts.push({
      categoryId,
      description: descriptions[categoryId] ?? "",
      priceAmount,
    });
  }

  if (!drafts.length) {
    throw new Error(
      "Add a starting price for at least one selected service. Customers can only book services with a saved price.",
    );
  }

  return drafts;
}
