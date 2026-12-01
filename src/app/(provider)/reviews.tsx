import { useEffect, useState } from "react";
import { router } from "expo-router";
import { ActivityIndicator, Text, View } from "react-native";
import { ProviderScreen } from "../../components/provider/ProviderScreen";
import { loadProviderReviews, type ProviderReviewRecord } from "../../features/catalog/catalogService";
import { supabase } from "../../lib/supabase";

export default function ProviderReviewsScreen() {
  const [reviews, setReviews] = useState<ProviderReviewRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!data.user) throw new Error("Sign in to view your ratings and reviews.");
        const result = await loadProviderReviews(data.user.id);
        if (active) setReviews(result);
      } catch (loadError) {
        if (active) {
          setError(
            loadError instanceof Error
              ? loadError.message
              : "Customer reviews could not be loaded.",
          );
        }
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  const average = reviews.length
    ? reviews.reduce((total, review) => total + review.rating, 0) / reviews.length
    : null;

  return (
    <ProviderScreen
      title="Ratings and reviews"
      subtitle="Customer feedback displayed on your provider profile."
      onBack={() => router.back()}
    >
      <View className="mb-3 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4">
        <Text className="text-3xl font-extrabold text-homefix-navy">
          {average === null ? "—" : `${average.toFixed(1)} / 5`}
        </Text>
        <Text className="mt-1 text-xs text-homefix-muted">
          {reviews.length} published customer {reviews.length === 1 ? "review" : "reviews"}
        </Text>
      </View>
      {isLoading ? (
        <ActivityIndicator accessibilityLabel="Loading reviews" />
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" className="mb-3 text-sm text-homefix-error">
          {error}
        </Text>
      ) : null}
      {!isLoading && !error && reviews.length === 0 ? (
        <Text className="text-sm leading-5 text-homefix-muted">
          Published customer reviews will appear here after your provider profile is published.
        </Text>
      ) : null}
      {reviews.map((review) => (
        <View
          key={review.id}
          className="mb-2 rounded-homefix-lg border border-homefix-border bg-homefix-surface p-4"
        >
          <View className="flex-row items-center justify-between gap-3">
            <Text className="text-sm font-bold text-homefix-navy">
              {"Customer"}
            </Text>
            <Text className="text-xs font-bold text-homefix-primary">
              {review.rating} / 5
            </Text>
          </View>
          <Text className="mt-1 text-xs text-homefix-muted">
            {new Date(review.created_at).toLocaleDateString()}
          </Text>
          <Text className="mt-2 text-sm leading-5 text-homefix-navy">
            {review.comment}
          </Text>
        </View>
      ))}
    </ProviderScreen>
  );
}
