import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { NetBuddyAvatar } from './NetBuddy';

export const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 px-4">
        <NetBuddyAvatar mood="greeting" size="lg" />
        <p className="font-display text-lg font-semibold text-ink">Checking your NetBridge session…</p>
        <p className="text-xs text-ink-muted">Securing your private travel and safety workspace</p>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return <>{children}</>;
};
