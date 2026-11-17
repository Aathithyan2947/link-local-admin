import type { ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouterState } from '@tanstack/react-router';
import { LogOut } from 'lucide-react';
import { useAuth } from '@/lib/auth';
import { pageTitleFor, Sidebar } from './sidebar';

export function AppLayout({ children }: { children: ReactNode }) {
  const { admin, logout } = useAuth();
  const navigate = useNavigate();
  const { location } = useRouterState();
  const qc = useQueryClient();

  // In-app navigation: a full page load of /login 404s on hosts without an SPA rewrite.
  // The cache is dropped after leaving so the next admin starts clean, as a reload used to.
  const onLogout = async () => {
    logout();
    await navigate({ to: '/login' });
    qc.clear();
  };

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar />
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* As the Figma's top bar (BUG-109): the page's name, then who is signed in. */}
        <header className="flex h-16 shrink-0 items-center justify-between border-b border-gray-100 bg-white px-6">
          <h2 className="text-lg font-bold text-gray-900">{pageTitleFor(location.pathname)}</h2>
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 border-l border-gray-200 pl-4">
              <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-50 text-sm font-bold text-brand-600">
                {admin?.name?.slice(0, 1).toUpperCase()}
              </div>
              <div className="text-right">
                <div className="text-sm font-semibold leading-tight">{admin?.name}</div>
                <div className="text-xs text-gray-400">{admin?.role}</div>
              </div>
            </div>
            <button
              onClick={onLogout}
              className="flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium text-gray-500 hover:bg-gray-50 hover:text-red-500"
            >
              <LogOut className="h-4 w-4" /> Logout
            </button>
          </div>
        </header>
        <main className="flex flex-1 flex-col overflow-y-auto bg-[#F8FAF7]">
          <div className="flex-1 p-6">{children}</div>
          <footer className="border-t border-gray-100 bg-white py-4 text-center text-sm font-semibold text-gray-800">
            ©2026 LinkLocal. All rights reserved.
          </footer>
        </main>
      </div>
    </div>
  );
}

export function PageHeader({
  breadcrumb,
  title,
  subtitle,
  actions,
}: {
  breadcrumb?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div>
        {breadcrumb && <Breadcrumb trail={breadcrumb} />}
        <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-gray-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

/** "Admin › Masters & Controls": the trail in grey, where you are in bold (Figma). */
function Breadcrumb({ trail }: { trail: string }) {
  const parts = trail.split(/\s*[›>]\s*/).filter(Boolean);
  return (
    <div className="mb-1 text-sm text-gray-400">
      {parts.map((p, i) => (
        <span key={i}>
          {i > 0 && <span className="mx-1">›</span>}
          <span className={i === parts.length - 1 && parts.length > 1 ? 'font-semibold text-gray-700' : undefined}>{p}</span>
        </span>
      ))}
    </div>
  );
}
