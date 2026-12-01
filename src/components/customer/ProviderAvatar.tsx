import { useState } from "react";
import { Image, Text, View } from "react-native";

type ProviderAvatarProps = {
  name: string;
  imageUrl: string;
  size?: number;
};

export function ProviderAvatar({ name, imageUrl, size = 58 }: ProviderAvatarProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const initials = name
    .split(" ")
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("");

  return (
    <View
      className="overflow-hidden bg-homefix-primary-soft"
      style={{ width: size, height: size, borderRadius: size / 2 }}
    >
      {imageFailed ? (
        <View
          className="absolute inset-0 items-center justify-center bg-homefix-primary-soft"
          style={{ borderRadius: size / 2 }}
        >
          <Text
            className="font-extrabold text-homefix-primary"
            style={{ fontSize: Math.max(12, size / 3.4) }}
          >
            {initials}
          </Text>
        </View>
      ) : (
        <Image
          source={{ uri: imageUrl }}
          className="h-full w-full"
          style={{ width: size, height: size, borderRadius: size / 2 }}
          resizeMode="cover"
          onError={() => setImageFailed(true)}
          accessibilityLabel={`${name} profile photo`}
        />
      )}
    </View>
  );
}
