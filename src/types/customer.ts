import type { ProviderPortfolioMedia } from "./provider";

export interface CustomerProfile {
  fullName: string;
  email: string;
  phone: string;
  avatarUrl: string;
}

export interface ServiceCategory {
  id: string;
  name: string;
  icon: string;
}

export interface ServiceProvider {
  id: string;
  fullName: string;
  businessName?: string;
  categoryIds: string[];
  rating: number;
  reviewCount: number;
  isVerified?: boolean;
  location: string;
  yearsExperience: number;
  isDemoVerified: boolean;
  availability: string;
  biography: string;
  serviceAreas: string[];
  profileImageUrl: string;
  phone: string;
}

export interface ProviderPortfolio {
  id: string;
  providerId: string;
  title: string;
  description: string;
  imageUrl: string;
  mediaItems?: ProviderPortfolioMedia[];
}

export interface CustomerReview {
  id: string;
  providerId: string;
  customerName: string;
  rating: number;
  comment: string;
  date: string;
}

export interface Favorite {
  providerId: string;
  savedAt: string;
}

export type BookingStatus =
  | "Pending"
  | "Accepted"
  | "Rejected"
  | "In Progress"
  | "Completed"
  | "Cancelled";

export interface Booking {
  id: string;
  reference: string;
  providerId: string;
  serviceId?: string | null;
  quotedPriceAmount?: number | null;
  quotedCurrency?: string | null;
  categoryId: string;
  description: string;
  serviceAddress: string;
  preferredDate: string;
  preferredTime: string;
  instructions: string;
  status: BookingStatus;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  sender: "customer" | "provider";
  text: string;
  sentAt: string;
  imageUrl?: string;
}

export interface Conversation {
  id: string;
  providerId: string;
  bookingId?: string;
  messages: ChatMessage[];
  unreadCount: number;
}

export interface SavedAddress {
  id: string;
  label: string;
  address: string;
  isDefault: boolean;
}

export interface CustomerNotification {
  id: string;
  title: string;
  message: string;
  date: string;
  read: boolean;
}
