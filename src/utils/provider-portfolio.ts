import type {
  ProviderPortfolioMedia,
  ProviderPortfolioProject,
} from "../types/provider";

export function getProviderPortfolioMedia(
  project: Pick<ProviderPortfolioProject, "id" | "imageUrl" | "mediaItems">,
): ProviderPortfolioMedia[] {
  if (project.mediaItems?.length) {
    return project.mediaItems;
  }
  if (!project.imageUrl) {
    return [];
  }

  const isSample = /^https?:\/\//i.test(project.imageUrl);
  return [
    {
      id: `legacy-${project.id}`,
      uri: project.imageUrl,
      mediaType: "image",
      source: isSample ? "sample" : "gallery",
      isPersistedLocally: false,
    },
  ];
}
