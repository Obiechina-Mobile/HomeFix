import { router } from "expo-router";
import { PolicyPage, type PolicySection } from "../../components/common/PolicyPage";

const sections: PolicySection[] = [
  {
    title: "Using this preview",
    body: "HomeFix is a home-services marketplace concept for customers and service providers. The screens in this build are a frontend preview, not a live service.",
  },
  {
    title: "Accounts and bookings",
    body: "Real accounts, saved addresses, bookings, and conversations use the configured Supabase project and are subject to role permissions. Demo accounts remain local previews and do not represent live service transactions.",
  },
  {
    title: "Payments and verification",
    body: "No payment is collected because no payment provider is connected. Provider verification documents can be securely submitted for review, while approval and publication remain separate admin decisions.",
  },
  {
    title: "Before launch",
    body: "These sample terms are not legal advice or a binding agreement. The final terms must be reviewed and approved for the markets where HomeFix operates.",
  },
];

export default function TermsScreen() {
  return (
    <PolicyPage
      title="Terms & Conditions"
      intro="Sample terms for the HomeFix frontend preview."
      sections={sections}
      onBack={() => router.back()}
    />
  );
}
