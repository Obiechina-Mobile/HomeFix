export type ProviderVerificationStatus =
  | "not_submitted"
  | "pending_review"
  | "approved"
  | "rejected"
  | "correction_required";

export type IdentityDocumentType =
  | "National Identity Card"
  | "Driver's Licence"
  | "International Passport";

export interface ProviderProfile {
  fullName: string;
  businessName: string;
  email: string;
  phone: string;
  location: string;
  categoryIds: string[];
  yearsExperience: number;
  biography: string;
  serviceAreas: string[];
  availability: "Available" | "Unavailable";
  workingHours: string;
  profileImageUrl: string;
  profileImageStoragePath?: string;
}

export type ProviderJobStatus =
  | "New request"
  | "Accepted"
  | "Rejected"
  | "In Progress"
  | "Completed"
  | "Cancelled";

export interface ProviderJob {
  id: string;
  reference: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  quotedPriceAmount?: number | null;
  quotedCurrency?: string | null;
  categoryId: string;
  description: string;
  serviceAddress: string;
  preferredDate: string;
  preferredTime: string;
  instructions: string;
  status: ProviderJobStatus;
  createdAt: string;
}

export interface ProviderPortfolioMedia {
  id: string;
  uri: string;
  mediaType: "image" | "video";
  source: "sample" | "gallery";
  storagePath?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  durationMs?: number;
  isPersistedLocally?: boolean;
}

export interface ProviderPortfolioProject {
  id: string;
  title: string;
  categoryId: string;
  description: string;
  imageUrl: string;
  mediaItems?: ProviderPortfolioMedia[];
}

export interface ProviderChatMessage {
  id: string;
  sender: "customer" | "provider";
  text: string;
  imageUrl?: string;
  sentAt: string;
}

export interface ProviderConversation {
  id: string;
  customerName: string;
  customerAvatarUrl: string;
  jobId?: string;
  unreadCount: number;
  messages: ProviderChatMessage[];
}

export interface ProviderVerificationRecord {
  documentType: IdentityDocumentType;
  legalName: string;
  demoAttachmentLabel: string;
  submittedAt: string;
}
