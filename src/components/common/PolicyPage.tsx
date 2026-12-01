import { Text, View } from "react-native";
import { AuthScreen } from "./AuthScreen";
import { DemoNotice } from "./DemoNotice";

export type PolicySection = {
  title: string;
  body: string;
};

type PolicyPageProps = {
  title: string;
  intro: string;
  sections: PolicySection[];
  onBack: () => void;
};

export function PolicyPage({ title, intro, sections, onBack }: PolicyPageProps) {
  return (
    <AuthScreen title={title} subtitle={intro} onBack={onBack}>
      <DemoNotice
        title="Preview copy"
        message="This sample information is for the frontend demo only and needs legal review before launch."
      />
      <View className="gap-3">
        {sections.map((section) => (
          <View
            key={section.title}
            className="gap-1 rounded-homefix-md border border-homefix-border bg-homefix-surface p-4"
          >
            <Text className="text-base font-bold text-homefix-navy">
              {section.title}
            </Text>
            <Text className="text-sm leading-[21px] text-homefix-muted">
              {section.body}
            </Text>
          </View>
        ))}
      </View>
    </AuthScreen>
  );
}
