import {
  BookOpen,
  History,
  LayoutDashboard,
  LogOut,
  Plus,
  Settings,
  Video,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { cn } from '../utils/cn.js';
import { Button } from './ui/Button.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/history', label: 'Meeting History', icon: History },
  { to: '/settings', label: 'Profile Settings', icon: Settings },
];

export function DashboardLayout({ breadcrumb, primaryAction, children }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Left Sidebar (260px) */}
      <aside className="hidden md:flex w-64 shrink-0 flex-col border-r border-slate-200 bg-white">
        <div className="h-16 px-6 flex items-center border-b border-slate-200">
          <Link
            to="/dashboard"
            className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-600 text-white">
              <Video className="h-4 w-4" />
            </span>
            VisioMeet AI
          </Link>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = location.pathname.startsWith(item.to);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap',
                  active
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                )}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200">
          <div className="mb-3 px-2 flex items-center gap-3">
            {user?.avatarUrl && (
              <img
                src={user.avatarUrl}
                alt={user?.name || 'User avatar'}
                className="h-9 w-9 rounded-full object-cover border border-slate-200 shrink-0"
              />
            )}
            <div className="min-w-0">
              <p className="text-sm font-semibold text-slate-900 truncate">
                {user?.name}
              </p>
              <p className="text-xs text-slate-500 capitalize">
                {user?.role} · {user?.preferredLanguage === 'hi-IN' ? 'Hindi' : 'English'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8">
          <div className="flex items-center gap-4 min-w-0">
            <Link
              to="/dashboard"
              className="md:hidden font-display text-base font-bold text-slate-900 whitespace-nowrap shrink-0"
            >
              VisioMeet AI
            </Link>
            <span className="text-sm text-slate-500 truncate">
              {breadcrumb || 'Workspace'}
            </span>
          </div>

          {/* Mobile quick nav */}
          <nav className="flex md:hidden items-center gap-3 text-xs font-medium text-slate-600">
            <Link to="/dashboard" className="hover:text-slate-900 whitespace-nowrap">
              Home
            </Link>
            <Link to="/history" className="hover:text-slate-900 whitespace-nowrap">
              History
            </Link>
            <Link to="/settings" className="hover:text-slate-900 whitespace-nowrap">
              Settings
            </Link>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {primaryAction ? (
              primaryAction
            ) : (
              <Button
                size="sm"
                onClick={() => navigate('/dashboard?new=1')}
              >
                <Plus className="h-4 w-4" />
                New Class
              </Button>
            )}
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>

        <footer className="px-6 py-4 border-t border-slate-200 bg-white text-xs text-slate-500 flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <BookOpen className="h-3.5 w-3.5" />
            VisioMeet AI Classroom Platform
          </span>
          <span>Live Speech-to-Diagram Assistance</span>
        </footer>
      </div>
    </div>
  );
}
