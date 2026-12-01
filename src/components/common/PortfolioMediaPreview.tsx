import { Image } from "react-native";
import { VideoView, useVideoPlayer } from "expo-video";
import type { ProviderPortfolioMedia } from "../../types/provider";

type PortfolioMediaPreviewProps = {
  item: ProviderPortfolioMedia;
  width: number;
  height: number;
  accessibilityLabel: string;
};

export function PortfolioMediaPreview({
  item,
  width,
  height,
  accessibilityLabel,
}: PortfolioMediaPreviewProps) {
  if (item.mediaType === "video") {
    return (
      <VideoPreview
        uri={item.uri}
        width={width}
        height={height}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }

  return (
    <Image
      source={{ uri: item.uri }}
      style={{ width, height }}
      resizeMode="cover"
      accessibilityLabel={accessibilityLabel}
    />
  );
}

function VideoPreview({
  uri,
  width,
  height,
  accessibilityLabel,
}: {
  uri: string;
  width: number;
  height: number;
  accessibilityLabel: string;
}) {
  const player = useVideoPlayer(uri);

  return (
    <VideoView
      style={{ width, height }}
      player={player}
      nativeControls
      contentFit="cover"
      accessibilityLabel={accessibilityLabel}
    />
  );
}
