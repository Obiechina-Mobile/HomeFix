import { Navigate, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { AdminLayout } from "./layout/AdminLayout";
import { LoginPage } from "./pages/LoginPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ConversationsPage } from "./pages/ConversationsPage";
import { BookingDetailsPage } from "./pages/bookings/BookingDetailsPage";
import { BookingsPage } from "./pages/bookings/BookingsPage";
import { CustomerDetailsPage } from "./pages/customers/CustomerDetailsPage";
import { CustomersPage } from "./pages/customers/CustomersPage";
import { ProviderDetailsPage } from "./pages/providers/ProviderDetailsPage";
import { ProvidersPage } from "./pages/providers/ProvidersPage";
import { ServiceCategoriesPage } from "./pages/categories/ServiceCategoriesPage";
import { ReviewsComplaintsPage } from "./pages/reviews/ReviewsComplaintsPage";
import { ReviewDetailsPage } from "./pages/reviews/ReviewDetailsPage";
import { ComplaintDetailsPage } from "./pages/reviews/ComplaintDetailsPage";
import { ReportsAnalyticsPage } from "./pages/reports/ReportsAnalyticsPage";
import { SettingsPage } from "./pages/SettingsPage";
import { VerificationDetailsPage } from "./pages/verifications/VerificationDetailsPage";
import { VerificationsPage } from "./pages/verifications/VerificationsPage";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <AdminLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<OverviewPage />} />
        <Route path="conversations" element={<ConversationsPage />} />
        <Route path="customers" element={<CustomersPage />} />
        <Route
          path="customers/:customerId"
          element={<CustomerDetailsPage />}
        />
        <Route path="bookings" element={<BookingsPage />} />
        <Route path="bookings/:bookingId" element={<BookingDetailsPage />} />
        <Route path="providers" element={<ProvidersPage />} />
        <Route path="providers/:providerId" element={<ProviderDetailsPage />} />
        <Route path="categories" element={<ServiceCategoriesPage />} />
        <Route
          path="reviews-complaints"
          element={<ReviewsComplaintsPage />}
        />
        <Route
          path="reviews/:reviewId"
          element={<ReviewDetailsPage />}
        />
        <Route
          path="complaints/:complaintId"
          element={<ComplaintDetailsPage />}
        />
        <Route path="reports" element={<ReportsAnalyticsPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="verifications" element={<VerificationsPage />} />
        <Route
          path="verifications/:requestId"
          element={<VerificationDetailsPage />}
        />
      </Route>
      <Route path="/" element={<Navigate to="/admin" replace />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
