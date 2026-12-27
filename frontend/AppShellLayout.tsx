import { Outlet } from 'react-router-dom';
import { useAlertSummary } from './useAlertSummary';

/**
 * Persistent parent layout route so the SSE EventSource connection
 * survives route transitions without reconnecting on every page click.
 */
export function AppShellLayout() {
  const summary = useAlertSummary();

  return (
    <div className="app-shell">
      <header className="top-header">
        <span>Admin Portal</span>
        <button type="button" aria-label={`Notifications (${summary.unreadCount} unread)`}>
          Bell ({summary.unreadCount})
        </button>
      </header>
      <main>
        <Outlet />
      </main>
    </div>
  );
}
