import { router } from "expo-router";
import { Pressable, ScrollView, Text, View } from "react-native";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { EmptyState } from "../../../components/customer/EmptyState";
import { ProviderDemoBanner } from "../../../components/provider/ProviderDemoBanner";
import { PrimaryButton } from "../../../components/common/PrimaryButton";
import { PortfolioMediaPreview } from "../../../components/common/PortfolioMediaPreview";
import { useProviderDemo } from "../../../features/provider/ProviderDemoProvider";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";
import { formatBookingCategoryId } from "../../../features/bookings/bookingDomain";
import { getProviderPortfolioMedia } from "../../../utils/provider-portfolio";

export default function ProviderPortfolioScreen() {
  const {
    portfolio,
    portfolioError,
    portfolioStatus,
    reloadPortfolio,
    isRemoteProviderAccount,
  } = useProviderDemo();
  const { categories: serviceCategories } =
    useServiceCategories(!isRemoteProviderAccount);

  return (
    <CustomerScreen
      title="Portfolio"
      subtitle={
        isRemoteProviderAccount
          ? "Manage the projects customers see on your published profile."
          : "Showcase completed home-service projects."
      }
    >
      <ProviderDemoBanner
        message={
          isRemoteProviderAccount
            ? "Your portfolio projects and media are stored privately in HomeFix. Customers can view them only when your profile is published."
            : "Portfolio changes and gallery media are saved on this device only. Sample pictures are available."
        }
      />
      {portfolioError ? (
        <View className="mb-3 gap-2">
          <Text accessibilityRole="alert" className="text-xs text-homefix-error">
            {portfolioError}
          </Text>
          {isRemoteProviderAccount && portfolioStatus === "error" ? (
            <Pressable onPress={() => void reloadPortfolio()}>
              <Text className="text-xs font-bold text-homefix-primary">
                Retry loading
              </Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {isRemoteProviderAccount && portfolioStatus === "loading" ? (
        <Text className="py-6 text-center text-sm text-homefix-muted">
          Loading your private portfolio...
        </Text>
      ) : null}
      {portfolio.length ? (
        portfolio.map((project) => {
          const mediaItems = getProviderPortfolioMedia(project);
          return (
            <View
              key={project.id}
              className="mb-3 overflow-hidden rounded-homefix-lg border border-homefix-border bg-homefix-surface"
            >
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerClassName="gap-2 p-2"
              >
                {mediaItems.map((item) => (
                  <View key={item.id} className="overflow-hidden rounded-homefix-md">
                    <PortfolioMediaPreview
                      item={item}
                      width={220}
                      height={132}
                      accessibilityLabel={`${project.title} ${
                        item.mediaType === "image" ? "image" : "video"
                      }`}
                    />
                    <Text className="bg-homefix-surface py-1 text-center text-xs font-semibold text-homefix-muted">
                      {item.mediaType === "image" ? "Image" : "Video"}
                    </Text>
                  </View>
                ))}
              </ScrollView>
              <Pressable
                accessibilityRole="button"
                onPress={() =>
                  router.push({
                    pathname: "/(provider)/portfolio/[projectId]",
                    params: { projectId: project.id },
                  })
                }
                className="gap-1 p-3"
              >
                <Text className="text-base font-extrabold text-homefix-navy">
                  {project.title}
                </Text>
                <Text className="text-xs font-semibold text-homefix-primary">
                  {serviceCategories.find((category) => category.id === project.categoryId)?.name ??
                    formatBookingCategoryId(project.categoryId)}
                </Text>
                <Text className="text-sm leading-5 text-homefix-muted">
                  {project.description}
                </Text>
                <Text className="mt-1 text-xs font-bold text-homefix-primary">
                  Preview and edit project ›
                </Text>
              </Pressable>
            </View>
          );
        })
      ) : portfolioStatus === "ready" ? (
        <EmptyState
          title="Your portfolio is empty"
          message="Add a project to preview how your work can be presented."
          actionLabel="Add a project"
          onAction={() => router.push("/(provider)/portfolio/new")}
        />
      ) : null}
      <PrimaryButton
        title="Add portfolio project"
        onPress={() => router.push("/(provider)/portfolio/new")}
      />
    </CustomerScreen>
  );
}
