import { router } from "expo-router";
import { View } from "react-native";
import { CategoryCard } from "../../../components/customer/CategoryCard";
import { CustomerScreen } from "../../../components/customer/CustomerScreen";
import { DemoBanner } from "../../../components/customer/DemoBanner";
import { useCustomerDemo } from "../../../features/customer/CustomerDemoProvider";
import { useServiceCategories } from "../../../features/catalog/useServiceCategories";

export default function ServiceCategoriesScreen() {
  const { isDemoCustomer } = useCustomerDemo();
  const { categories, loading, error } = useServiceCategories(isDemoCustomer);
  return (
    <CustomerScreen
      title="All services"
      subtitle="Choose a service to browse matching professionals."
      onBack={() => router.back()}
    >
      <View className="mb-4 flex-row flex-wrap justify-between gap-2">
        {categories.map((category) => (
          <CategoryCard
            key={category.id}
            category={category}
            onPress={() =>
              router.push({
                pathname: "/(customer)/categories/[categoryId]",
                params: { categoryId: category.id },
              })
            }
          />
        ))}
      </View>
      {loading ? <DemoBanner message="Loading service categories from HomeFix." /> : null}
      {error ? <DemoBanner message={`Service categories could not be refreshed: ${error}`} /> : null}
    </CustomerScreen>
  );
}
