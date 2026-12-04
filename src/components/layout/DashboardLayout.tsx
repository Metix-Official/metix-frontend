'use client';

import React, { useState, useEffect } from 'react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { MobileBottomNav, hasMobileBottomNav } from './MobileBottomNav';
import { getStoredToken, getStoredUser, fetchUserProfile, UserProfile } from '@/lib/api';
import { canAccessRoute, getDefaultRoleDashboard, getUserRole } from '@/lib/roles';
import { useRouter, usePathname, notFound } from 'next/navigation';
import { AccountStatusModal } from '@/components/public/AccountStatusModal';
import { Loader2, ShieldAlert, ArrowLeft } from 'lucide-react';
import Link from 'next/link';

interface DashboardLayoutProps {
  children: React.ReactNode;
  pageTitle?: string;
  activeNav?: string;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  children,
  pageTitle = 'Dashboard',
  activeNav = 'Dashboard',
}) => {
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean | null>(null);
  const [isAuthorized, setIsAuthorized] = useState<boolean | null>(null);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    async function initUser() {
      const token = getStoredToken();
      const currentUser = getStoredUser();

      if (!token) {
        setIsAuthenticated(false);
        setIsAuthorized(false);
        router.replace('/');
        return;
      }

      setUser(currentUser);
      setIsAuthenticated(true);

      // Check immediate access using stored user
      const initialAccess = canAccessRoute(currentUser, pathname);
      setIsAuthorized(initialAccess);

      // Refresh profile from backend API asynchronously
      const freshUser = await fetchUserProfile();
      if (freshUser) {
        setUser(freshUser);
        const freshAccess = canAccessRoute(freshUser, pathname);
        setIsAuthorized(freshAccess);
      }
    }

    initUser();

    const handleProfileUpdate = () => {
      const updatedUser = getStoredUser();
      setUser(updatedUser);
      setIsAuthorized(canAccessRoute(updatedUser, pathname));
    };

    window.addEventListener('user-profile-updated', handleProfileUpdate);
    return () => {
      window.removeEventListener('user-profile-updated', handleProfileUpdate);
    };
  }, [router, pathname]);

  // Loading state while checking authentication and route authorization
  if (isAuthenticated === null || isAuthorized === null) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center space-y-3">
        <Loader2 className="w-8 h-8 text-blue-700 animate-spin" />
        <p className="text-xs font-bold text-slate-600">
          Memeriksa Hak Akses Metix...
        </p>
      </div>
    );
  }

  // Intercept INACTIVE or BLOCKED account status immediately
  const userStatus = (user?.status || '').toUpperCase();
  if (userStatus === 'INACTIVE' || userStatus === 'BLOCKED') {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <AccountStatusModal
          isOpen={true}
          status={userStatus}
          userName={user?.name}
          userEmail={user?.email}
          onClose={() => {
            router.replace('/');
          }}
        />
      </div>
    );
  }

  // Unauthorized Access UI (Trigger 404 Not Found Page)
  if (isAuthorized === false) {
    notFound();
  }

  const showMobileBottomNav = hasMobileBottomNav(user);

  return (
    <div className="min-h-screen bg-slate-50/70 text-slate-900 font-sans antialiased selection:bg-blue-500 selection:text-white flex">
      {/* Sidebar Component */}
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        activePath={activeNav}
        user={user}
      />

      {/* Main Content Layout Wrapper */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-56 transition-all duration-300">
        {/* Header Component */}
        <Header
          onMenuClick={() => setIsSidebarOpen(true)}
          pageTitle={pageTitle}
          user={user}
        />

        {/* Main Content Body */}
        <main className={`flex-1 p-3.5 sm:p-5 lg:p-6 max-w-7xl w-full mx-auto space-y-5 ${showMobileBottomNav ? 'pb-24 lg:pb-6' : ''}`}>
          {children}
        </main>
      </div>

      {/* Mobile Android-style Bottom Navigation Bar (Buyer & Owner) */}
      <MobileBottomNav user={user} />
    </div>
  );
};
