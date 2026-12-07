import { NavLink, Outlet } from 'react-router-dom';
import { AGENT_NAME } from '../api/types';
import { usePendingActions } from '../hooks/queries';
import { useTheme } from './ThemeProvider';

interface NavItem {
  to: string;
  label: string;
  short: string; // label under the icon in the phone tab bar
  icon: string; // emoji keeps the bundle tiny and needs no icon lib
}

export const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', short: 'Home', icon: '▦' },
  { to: '/chat', label: 'Chat', short: 'Chat', icon: '💬' },
  { to: '/brief', label: 'Brief', short: 'Brief', icon: '📰' },
  { to: '/approvals', label: 'Approvals', short: 'Approve', icon: '✅' },
  { to: '/deadlines', label: 'Deadlines', short: 'Due', icon: '⏰' },
  { to: '/settings', label: 'Settings', short: 'Settings', icon: '⚙️' },
];

/** Number of drafts waiting for approval (shared query; refreshed after approve/reject). */
function usePendingCount(): number {
  return usePendingActions().data?.length ?? 0;
}

function PendingBadge({ count }: { count: number }) {
  if (!count) return null;
  return (
    <span
      className="ml-auto inline-flex min-w-5 items-center justify-center rounded-full bg-green-600 px-1.5 text-[10px] font-semibold leading-5 text-white"
      aria-label={`${count} pending`}
    >
      {count}
    </span>
  );
}

function ThemeToggle() {
  const { theme, toggle } = useTheme();
  return (
    <button
      onClick={toggle}
      className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
      aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} mode`}
    >
      {theme === 'dark' ? '☀️' : '🌙'}
    </button>
  );
}

/**
 * Phone tab bar (hidden from md up). Fixed to the bottom, above the iOS home
 * indicator; one column per destination. Also used by the Dashboard.
 */
export function TabBar() {
  const pending = usePendingCount();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-6 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-950/95"
      aria-label="Primary"
    >
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          className={({ isActive }) =>
            `relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[10px] leading-tight ${
              isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
            }`
          }
        >
          <span aria-hidden className="text-lg leading-none">
            {item.icon}
          </span>
          <span className="max-w-full truncate">{item.short}</span>
          {item.to === '/approvals' && pending > 0 && (
            <span
              className="absolute right-[18%] top-1 min-w-4 rounded-full bg-green-600 px-1 text-center text-[9px] font-semibold leading-4 text-white"
              aria-label={`${pending} pending`}
            >
              {pending}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );
}

/** Space to leave at the bottom of scrolling content on phones so the tab bar never covers it. */
export const TAB_BAR_PADDING = 'pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0';

/**
 * App shell: a sidebar on desktop (md+) and a bottom tab bar on phones.
 * The <Outlet> renders the active screen.
 */
export function Layout() {
  const pending = usePendingCount();
  return (
    <div className="mx-auto flex h-full max-w-6xl md:gap-4">
      {/* Desktop sidebar */}
      <aside className="hidden w-52 shrink-0 flex-col border-r border-slate-200 p-4 md:flex dark:border-slate-800">
        <div className="mb-6 flex items-center justify-between">
          <span className="text-lg font-semibold">{AGENT_NAME}</span>
          <ThemeToggle />
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium ${
                  isActive
                    ? 'bg-slate-100 text-slate-900 dark:bg-slate-800 dark:text-white'
                    : 'text-slate-600 hover:bg-slate-50 dark:text-slate-400 dark:hover:bg-slate-900'
                }`
              }
            >
              <span aria-hidden>{item.icon}</span>
              {item.label}
              {item.to === '/approvals' && <PendingBadge count={pending} />}
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex items-center justify-between border-b border-slate-200 px-4 py-2 md:hidden dark:border-slate-800">
          <span className="text-lg font-semibold">{AGENT_NAME}</span>
          <ThemeToggle />
        </header>

        <main className={`min-h-0 flex-1 overflow-y-auto ${TAB_BAR_PADDING}`}>
          <Outlet />
        </main>

        <TabBar />
      </div>
    </div>
  );
}
