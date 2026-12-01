import { router } from "expo-router";
import { PolicyPage, type PolicySection } from "../../components/common/PolicyPage";

const sections: PolicySection[] = [
  {
    title: "Data in this preview",
    body: "The app can create and authenticate real accounts through Supabase when a real account is selected. Account profiles, bookings, addresses, messages, verification documents, portfolio media, and notifications may be stored by Supabase according to the account's role and permissions.",
  },
  {
    title: "Connected services",
    body: "Authentication, database records, Storage files, realtime updates, and notification delivery use the configured Supabase project. Email delivery, SMS verification, analytics, and payment processing require separate production configuration and are not enabled by this build.",
  },
  {
    title: "Future production service",
    body: "A production privacy notice must explain what information is collected, why it is used, how long it is retained, and how people can exercise their rights.",
  },
  {
    title: "Before launch",
    body: "This sample is not a legal privacy notice. Final wording and data practices require review before collecting real customer or worker information.",
  },
];

export default function PrivacyScreen() {
  return (
    <PolicyPage
      title="Privacy Policy"
      intro="Sample privacy information for the HomeFix frontend preview."
      sections={sections}
      onBack={() => router.back()}
    />
  );
}
