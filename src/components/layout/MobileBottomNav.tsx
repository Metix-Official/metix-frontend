'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  LayoutDashboard,
  Send,
  Ticket,
  User,
  Users,
  Settings,
  ShoppingBag,
  CreditCard,
  Wallet,
} from 'lucide-react';
import { UserProfile } from '@/lib/api';
import { getUserRole, ROLES, UserRole } from '@/lib/roles';

interface MobileBottomNavProps {
  user?: UserProfile | null;
}

interface BottomNavTabItem {
  name: string;
  href: string;
  icon: React.ElementType;
  isElevatedCenter?: boolean;
}

const ROLE_BOTTOM_TABS: Partial<Record<UserRole, BottomNavTabItem[]>> = {
  [ROLES.BUYER]: [
    {
      name: 'Dashboard',
      href: '/dashboard',
      icon: LayoutDashboard,
    },
    {
      name: 'Transfer Tiket',
      href: '/dashboard/transfers',
      icon: Send,
    },
    {
      name: 'Tiket Saya',
      href: '/dashboard/tickets',
      icon: Ticket,
      isElevatedCenter: true,
    },
    {
      name: 'Profil',
      href: '/dashboard/profile',
      icon: User,
    },
    {
      name: 'Pengaturan',
      href: '/dashboard/settings',
      icon: Settings,
    },
  ],
  [ROLES.OWNER]: [
    {
      name: 'Dashboard',
      href: '/dashboard',
      icon: LayoutDashboard,
    },
    {
      name: 'User',
      href: '/dashboard/users',
      icon: Users,
    },
    {
      name: 'Order',
      href: '/dashboard/orders',
      icon: ShoppingBag,
    },
    {
      name: 'Payment',
      href: '/dashboard/payments',
      icon: CreditCard,
    },
    {
      name: 'Persetujuan Dana',
      href: '/dashboard/withdrawals',
      icon: Wallet,
    },
  ],
};

export function hasMobileBottomNav(user?: UserProfile | null): boolean {
  const role = getUserRole(user);
  return Boolean(role && ROLE_BOTTOM_TABS[role]);
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({ user }) => {
  const pathname = usePathname();
  const currentRole = getUserRole(user);
  const tabs = currentRole ? ROLE_BOTTOM_TABS[currentRole] : undefined;

  if (!tabs || tabs.length === 0) {
    return null;
  }

  const isRouteActive = (href: string): boolean => {
    if (href === '/dashboard') {
      return pathname === '/dashboard' || pathname === '/dashboard/';
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const navLabel =
    currentRole === ROLES.OWNER ? 'Navigasi Cepat Owner' : 'Navigasi Bawah Pembeli';

  return (
    <nav
      aria-label={navLabel}
      className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-lg border-t border-slate-200/90 shadow-[0_-6px_24px_rgba(15,23,42,0.08)] pb-[env(safe-area-inset-bottom,0px)] select-none"
    >
      <div className="grid grid-cols-5 items-end h-[64px] max-w-lg mx-auto px-1">
        {tabs.map((item) => {
          const IconComponent = item.icon;
          const isActive = isRouteActive(item.href);

          if (item.isElevatedCenter) {
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? 'page' : undefined}
                title={item.name}
                className="relative flex flex-col items-center justify-end pb-2 w-full min-w-0 group active:scale-95 transition-transform"
              >
                <div
                  className={`-mt-5 w-13 h-13 rounded-full flex items-center justify-center transition-all duration-200 ${
                    isActive
                      ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white ring-4 ring-blue-100 shadow-lg shadow-blue-600/40 scale-105'
                      : 'bg-gradient-to-br from-blue-600 to-blue-700 text-white ring-4 ring-white shadow-md shadow-blue-600/30 group-hover:scale-105'
                  }`}
                >
                  <IconComponent className="w-6 h-6 text-white" strokeWidth={2.25} />
                </div>
                <span
                  className={`mt-1 block w-full text-[9.5px] sm:text-[10.5px] leading-none tracking-tight text-center px-1 truncate ${
                    isActive ? 'text-blue-700 font-black' : 'text-slate-600 font-bold'
                  }`}
                >
                  {item.name}
                </span>
              </Link>
            );
          }

          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive ? 'page' : undefined}
              title={item.name}
              className="relative flex flex-col items-center justify-end pt-2 pb-2 w-full min-w-0 group active:scale-95 transition-transform"
            >
              {isActive && (
                <span className="absolute top-0 w-7 h-0.5 rounded-b-full bg-blue-600" />
              )}
              <div
                className={`px-3 py-1 rounded-full transition-colors duration-200 ${
                  isActive
                    ? 'bg-blue-50 text-blue-600'
                    : 'text-slate-400 group-hover:text-blue-600 group-hover:bg-slate-50'
                }`}
              >
                <IconComponent
                  className={`w-[19px] h-[19px] transition-transform duration-200 ${
                    isActive ? 'text-blue-600 scale-105' : 'text-slate-400 group-hover:text-blue-600'
                  }`}
                  strokeWidth={isActive ? 2.4 : 2}
                />
              </div>
              <span
                className={`mt-1 block w-full text-[9.5px] sm:text-[10.5px] leading-none tracking-tight text-center px-1 truncate ${
                  isActive ? 'text-blue-700 font-extrabold' : 'text-slate-500 font-semibold group-hover:text-blue-600'
                }`}
              >
                {item.name}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
};
