import { useState, useEffect, useMemo } from 'react';
import { Card } from '../../../components/ui/Card';
import { getUsers, updateUserStatus } from '../../../api/admin';
import { useTranslation } from 'react-i18next';
import { notifyError, notifySuccess } from '../../../utils/notifications';

// The four states an account can be in, in the order an administrator works through
// them. Shared by the status filter and the per-row action dropdown so a status can
// never be filterable but not settable, or the reverse.
const USER_STATUSES = [
  { value: 'active', filterLabel: 'Active', actionLabel: 'Activate' },
  { value: 'pending', filterLabel: 'Pending', actionLabel: 'Set Pending' },
  { value: 'suspended', filterLabel: 'Suspended', actionLabel: 'Suspend' },
  { value: 'disabled', filterLabel: 'Disabled', actionLabel: 'Disable' },
] as const;

export default function UserManagementPage() {
  const { t } = useTranslation();
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  useEffect(() => {
    fetchUsers();
  }, []);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const data = await getUsers();
      setUsers(data as any[]);
    } catch (error) {
      console.error('Failed to fetch users:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleStatusChange = async (id: string, newStatus: string) => {
    try {
      await updateUserStatus(id, newStatus);
      // Optimistic update
      setUsers(users.map(u => u.id === id ? { ...u, status: newStatus } : u));
      notifySuccess('User status updated successfully.');
    } catch (error) {
      console.error('Failed to update status:', error);
      notifyError('Failed to update status');
    }
  };

  // Counts come from the unfiltered list so the dropdown keeps telling you how many
  // accounts are in each state while a filter is applied.
  const statusCounts = useMemo(() => {
    return users.reduce<Record<string, number>>((acc, user) => {
      const status = String(user.status || '').toLowerCase();
      acc[status] = (acc[status] || 0) + 1;
      return acc;
    }, {});
  }, [users]);

  const filteredUsers = useMemo(() => {
    const term = search.trim().toLowerCase();
    return users.filter(user => {
      if (statusFilter !== 'all' && String(user.status || '').toLowerCase() !== statusFilter) {
        return false;
      }
      if (!term) return true;
      // Role is matched on both the raw value and its displayed form, so searching
      // "farm manager" finds a user stored as "farm_manager".
      const role = String(user.role || '');
      return [user.full_name, user.email, role, role.replace(/_/g, ' ')]
        .some(field => String(field || '').toLowerCase().includes(term));
    });
  }, [users, search, statusFilter]);

  const isFiltered = search.trim() !== '' || statusFilter !== 'all';

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
  };

  return (
    <Card title={t("User Management")} subtitle={t("Manage all system users, roles, and access status")} variant="dark" className="border-white/10 bg-white/[0.08] backdrop-blur-2xl">
      {loading ? (
        <div className="p-4 text-slate-300">Loading users...</div>
      ) : (
        <>
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="min-w-[16rem] flex-1 block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              {t("Search")}
            </span>
            <input
              type="search"
              className="farm-input w-full"
              placeholder={t("Search by name, email, or role")}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-300">
              {t("Status")}
            </span>
            <select
              className="farm-input"
              value={statusFilter}
              onChange={e => setStatusFilter(e.target.value)}
            >
              <option value="all">{t("All statuses")} ({users.length})</option>
              {USER_STATUSES.map(status => (
                <option key={status.value} value={status.value}>
                  {t(status.filterLabel)} ({statusCounts[status.value] || 0})
                </option>
              ))}
            </select>
          </label>
          {isFiltered && (
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-xl border border-white/10 bg-slate-950/70 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-white/10"
            >
              {t("Clear filters")}
            </button>
          )}
          <p className="ml-auto pb-2 text-sm text-slate-400">
            {/* One interpolated string rather than concatenated fragments, so
                translators can reorder the numbers to suit their language. */}
            {t('Showing {{shown}} of {{total}} users', { shown: filteredUsers.length, total: users.length })}
          </p>
        </div>
        <div className="overflow-x-auto rounded-[1.35rem] border border-white/10">
          <table className="min-w-full divide-y divide-white/10 text-left text-sm">
            <thead className="bg-slate-950/80 text-slate-300">
              <tr>
                <th className="px-4 py-3 font-semibold">{t("Name")}</th>
                <th className="px-4 py-3 font-semibold">{t("Email")}</th>
                <th className="px-4 py-3 font-semibold">{t("Role")}</th>
                <th className="px-4 py-3 font-semibold">{t("Status")}</th>
                <th className="px-4 py-3 font-semibold">{t("Joined Date")}</th>
                <th className="px-4 py-3 font-semibold text-right">{t("Actions")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10 bg-slate-950/30">
              {filteredUsers.map(user => (
                <tr key={user.id} className="hover:bg-white/5">
                  <td className="px-4 py-3 font-medium text-white">{user.full_name}</td>
                  <td className="px-4 py-3 text-slate-300">{user.email}</td>
                  <td className="px-4 py-3 text-slate-300 capitalize">{user.role.replace('_', ' ')}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${
                      user.status === 'active' ? 'bg-emerald-50 text-emerald-700' : 
                      user.status === 'pending' ? 'bg-amber-50 text-amber-700' :
                      user.status === 'suspended' ? 'bg-red-50 text-red-700' :
                      'bg-slate-100 text-slate-700'
                    }`}>
                      {/* Fall back to the raw value so an unexpected status is still
                          visible rather than rendering as an empty badge. */}
                      {t(USER_STATUSES.find(s => s.value === user.status)?.filterLabel ?? user.status)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-500">
                    {new Date(user.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <select 
                    className="text-sm rounded-xl border border-white/10 bg-slate-950/70 p-2 text-white"
                      value={user.status}
                      onChange={(e) => handleStatusChange(user.id, e.target.value)}
                    >
                      {USER_STATUSES.map(status => (
                        <option key={status.value} value={status.value}>
                          {t(status.actionLabel)}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
              {filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    {/* Distinguish "nothing matches your filters" from "there are no
                        users at all" -- the fix for the first is to clear the filters. */}
                    {isFiltered ? t("No users match the current filters.") : t("No users found.")}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        </>
      )}
    </Card>
  );
}
