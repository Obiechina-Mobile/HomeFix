import { Image } from "react-native";

const fullLogo = require("../../../assets/images/homefix-logo-full.png");
const compactLogo = require("../../../assets/images/homefix-logo-compact.png");

export function BrandMark({ compact = false }: { compact?: boolean }) {
  return (
    <Image
      source={compact ? compactLogo : fullLogo}
      resizeMode="contain"
      accessibilityLabel="HomeFix official logo"
      accessible
      style={{ width: compact ? 144 : 250, height: compact ? 78 : 145 }}
    />
  );
}
