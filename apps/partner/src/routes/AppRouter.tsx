import { BrowserRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { PartnerLayout } from '../layouts/PartnerLayout.tsx';
import { AvailabilityPage } from '../pages/AvailabilityPage.tsx';
import { ComingSoonPage } from '../pages/ComingSoonPage.tsx';
import { DashboardPage } from '../pages/DashboardPage.tsx';
import { ProfilePage } from '../pages/ProfilePage.tsx';
import { ReportsPage } from '../pages/ReportsPage.tsx';
import { ServiceAreasPage } from '../pages/ServiceAreasPage.tsx';
import { SettingsPage } from '../pages/SettingsPage.tsx';
import { SignInPage } from '../pages/SignInPage.tsx';
import { ProtectedRoute } from './ProtectedRoute.tsx';

function PartnerShell() {
  return (
    <PartnerLayout>
      <Outlet />
    </PartnerLayout>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignInPage />} />

      <Route element={<ProtectedRoute />}>
        <Route element={<PartnerShell />}>
          <Route path="/" element={<DashboardPage />} />
          <Route
            path="/orders"
            element={
              <ComingSoonPage
                title="Orders & Fulfilment"
                description="Order acceptance, dispatch updates, and fulfilment tracking will be enabled once the Partner Orders API contract is implemented."
                contractStatus="Backend contract pending"
              />
            }
          />
          <Route path="/availability" element={<AvailabilityPage />} />
          <Route path="/service-areas" element={<ServiceAreasPage />} />
          <Route
            path="/notifications"
            element={
              <ComingSoonPage
                title="Notifications"
                description="Real-time order assignment alerts and account notifications will be enabled once Partner Notification endpoints are available."
                contractStatus="Backend contract pending"
              />
            }
          />
          <Route path="/reports" element={<ReportsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
