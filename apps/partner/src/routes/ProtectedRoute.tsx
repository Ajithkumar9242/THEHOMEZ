import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { UserStatus, UserType } from '@thehomez/shared-types';
import { Spin } from 'antd';
import { useAuth } from '../providers/AuthProvider.tsx';

export function ProtectedRoute() {
  const { user, status } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return (
      <div className="route-loading" role="status" aria-label="Checking partner session">
        <Spin size="large" />
      </div>
    );
  }

  if (
    status !== 'signed-in' ||
    !user ||
    user.userType !== UserType.PARTNER ||
    user.status !== UserStatus.ACTIVE ||
    !user.partnerId
  ) {
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  }

  return <Outlet />;
}
