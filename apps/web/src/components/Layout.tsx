import { NavLink, Outlet } from 'react-router-dom';
import { AGENT_NAME } from '../api/types';
import { useTheme } from './ThemeProvider';

interface NavItem {
  to: string;
  label: string;
  icon: string; // emoji keeps the bundle tiny and needs no icon lib
}

const NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: '▦' },
  { to: '/chat', label: 'Chat', icon: '💬' },
  { to: '/brief', label: 'Brief', icon: '📰' },
  { to: '/approvals', label: 'Approvals', icon: '✅' },
  { to: '/deadlines', label: 'Deadlines', icon: '⏰' },
  { to: '/settings', label: 'Settings', icon: '⚙️' },
];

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
 * App shell: a sidebar on desktop (md+) and a bottom tab bar on phones.
 * The <Outlet> renders the active screen.
 */
export function Layout() {
  return (
    <div className="mx-auto flex h-full max-w-5xl md:gap-4">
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
            </NavLink>
          ))}
        </nav>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex items-center justify-between border-b border-slate-200 p-3 md:hidden dark:border-slate-800">
          <span className="text-lg font-semibold">{AGENT_NAME}</span>
          <ThemeToggle />
        </header>

        <main className="min-h-0 flex-1 overflow-y-auto pb-20 md:pb-0">
          <Outlet />
        </main>

        {/* Mobile bottom tab bar */}
        <nav
          className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden dark:border-slate-800 dark:bg-slate-950/95"
          aria-label="Primary"
        >
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                `flex flex-col items-center gap-0.5 py-2 text-[11px] ${
                  isActive ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500 dark:text-slate-400'
                }`
              }
            >
              <span aria-hidden className="text-lg">
                {item.icon}
              </span>
              {item.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  );
}
