import { demoCategories } from "./customer-demo";
import type {
  ProviderConversation,
  ProviderJob,
  ProviderPortfolioProject,
  ProviderProfile,
} from "../types/provider";

export const demoProviderAccount = {
  fullName: "David Okoye",
  email: "david@example.com",
  phone: "+234 803 555 0181",
};

export const demoProviderProfile: ProviderProfile = {
  ...demoProviderAccount,
  businessName: "David Paints",
  location: "Lekki, Lagos",
  categoryIds: ["painter"],
  yearsExperience: 8,
  biography:
    "Residential painter focused on careful preparation, neat finishes, and clear project updates.",
  serviceAreas: ["Lekki", "Victoria Island", "Ajah"],
  availability: "Available",
  workingHours: "Mon–Sat, 8:00 AM–5:00 PM",
  profileImageUrl:
    "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=400&h=400&q=80",
};

export const providerDemoJobs: ProviderJob[] = [
  {
    id: "provider-job-new",
    reference: "HF-DEMO-2101",
    customerName: "Chioma Okafor",
    customerPhone: "+234 803 555 0142",
    customerEmail: "chioma@example.com",
    categoryId: "painter",
    description: "Touch up two bedroom walls after moving furniture.",
    serviceAddress: "5 Admiralty Way, Lekki, Lagos",
    preferredDate: "Nov 20, 2026",
    preferredTime: "02:00 PM",
    instructions: "Please message before arriving.",
    status: "New request",
    createdAt: "2026-11-15T10:00:00.000Z",
  },
  {
    id: "provider-job-accepted",
    reference: "HF-DEMO-2098",
    customerName: "T. A.",
    customerPhone: "+234 803 555 0143",
    customerEmail: "ta@example.com",
    categoryId: "painter",
    description: "Repaint the sitting room in a light neutral shade.",
    serviceAddress: "18 Freedom Way, Lekki, Lagos",
    preferredDate: "Nov 21, 2026",
    preferredTime: "09:00 AM",
    instructions: "Call at the gate.",
    status: "Accepted",
    createdAt: "2026-11-14T09:30:00.000Z",
  },
  {
    id: "provider-job-progress",
    reference: "HF-DEMO-2086",
    customerName: "N. E.",
    customerPhone: "+234 803 555 0144",
    customerEmail: "ne@example.com",
    categoryId: "painter",
    description: "Prepare and paint the guest room walls.",
    serviceAddress: "9 Oniru Road, Victoria Island, Lagos",
    preferredDate: "Nov 19, 2026",
    preferredTime: "11:00 AM",
    instructions: "Visitor parking is available.",
    status: "In Progress",
    createdAt: "2026-11-12T11:00:00.000Z",
  },
  {
    id: "provider-job-completed",
    reference: "HF-DEMO-2059",
    customerName: "M. I.",
    customerPhone: "+234 803 555 0145",
    customerEmail: "mi@example.com",
    categoryId: "painter",
    description: "Paint a small home office and repair two nail holes.",
    serviceAddress: "27 Admiralty Road, Lekki, Lagos",
    preferredDate: "Nov 10, 2026",
    preferredTime: "10:00 AM",
    instructions: "",
    status: "Completed",
    createdAt: "2026-11-08T08:30:00.000Z",
  },
  {
    id: "provider-job-rejected",
    reference: "HF-DEMO-2022",
    customerName: "A. O.",
    customerPhone: "+234 803 555 0146",
    customerEmail: "ao@example.com",
    categoryId: "painter",
    description: "Request for exterior painting consultation.",
    serviceAddress: "3 Marina Road, Lagos Island, Lagos",
    preferredDate: "Nov 04, 2026",
    preferredTime: "01:00 PM",
    instructions: "",
    status: "Rejected",
    createdAt: "2026-11-02T08:00:00.000Z",
  },
];

export const providerDemoPortfolio: ProviderPortfolioProject[] = [
  {
    id: "provider-portfolio-1",
    title: "Lekki living room refresh",
    categoryId: "painter",
    description: "Interior wall preparation and finish painting.",
    imageUrl:
      "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=900&q=80",
  },
];

export const providerDemoConversations: ProviderConversation[] = [
  {
    id: "provider-conversation-chioma",
    customerName: "Chioma Okafor",
    customerAvatarUrl:
      "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=240&q=80",
    jobId: "provider-job-new",
    unreadCount: 1,
    messages: [
      {
        id: "provider-message-chioma-1",
        sender: "customer",
        text: "Would an afternoon appointment be possible?",
        sentAt: "9:22 AM",
      },
    ],
  },
  {
    id: "provider-conversation-ta",
    customerName: "T. A.",
    customerAvatarUrl:
      "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=240&q=80",
    jobId: "provider-job-accepted",
    unreadCount: 0,
    messages: [
      {
        id: "provider-message-ta-1",
        sender: "provider",
        text: "I will bring a few colour options to review.",
        sentAt: "Yesterday",
      },
    ],
  },
];

export const providerDemoReviews = [
  {
    id: "provider-review-1",
    customerName: "T. A.",
    rating: 5,
    date: "Oct 18, 2026",
    comment: "Careful work and a very tidy finish. Kept me updated throughout.",
  },
  {
    id: "provider-review-2",
    customerName: "N. E.",
    rating: 4,
    date: "Sep 30, 2026",
    comment: "Good communication and completed the rooms on schedule.",
  },
] as const;

export const providerServiceCategories = demoCategories;
