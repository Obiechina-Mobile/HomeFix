import { Pressable, Text } from "react-native";
import type { ServiceCategory } from "../../types/customer";

export function CategoryCard({
  category,
  onPress,
  compact = false,
}: {
  category: ServiceCategory;
  onPress: () => void;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Browse ${category.name} professionals`}
      onPress={onPress}
      className={`min-h-[92px] items-center justify-center gap-1 rounded-homefix-md border border-homefix-border bg-homefix-surface p-2 ${
        compact ? "w-[88px]" : "w-[31%] min-h-24"
      }`}
      style={({ pressed }) => ({ opacity: pressed ? 0.78 : 1 })}
    >
      <Text className="text-[26px]">{category.icon}</Text>
      <Text
        numberOfLines={2}
        className="text-center text-xs font-semibold text-homefix-navy"
      >
        {category.name}
      </Text>
    </Pressable>
  );
}
