'use client';

/**
 * User Management Table
 *
 * Displays and manages platform users with filtering,
 * role management, and status controls
 */

import { useState, useEffect } from 'react';
import type { AdminUser as User } from '../lib/adminApi';

interface UserManagementTableProps {
  onUserAction?: (userId: string, action: string) => void;
}

export function UserManagementTable({ onUserAction }: UserManagementTableProps) {
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | User['identity_type']>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | User['status']>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  useEffect(() => {
    fetchUsers();
  }, [filter, statusFilter]);

  const fetchUsers = async () => {
    setIsLoading(true);
    try {
      const params = new URLSearchParams();
      if (filter !== 'all') params.append('identity_type', filter);
      if (statusFilter !== 'all') params.append('status', statusFilter);
      if (searchQuery) params.append('search', searchQuery);

      const response = await fetch(`/api/users?${params.toString()}`);
      if (!response.ok) throw new Error('Failed to fetch users');

      const data = await response.json();
      setUsers(Array.isArray(data) ? data : data.users || []);
    } catch (error) {
      console.error('Failed to fetch users:', error);
      setUsers([]);
    } finally {
      setIsLoading(false);
    }
  };

  const getStatusBadge = (status: User['status']) => {
    const colors = {
      active: 'bg-arc-success-dim text-arc-success',
      inactive: 'bg-arc-bg-2 text-arc-text-1',
      suspended: 'bg-arc-danger-dim text-arc-danger',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[status]}`}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </span>
    );
  };

  const getRoleBadge = (role: User['identity_type']) => {
    const colors = {
      artist: 'bg-arc-gold-dim text-arc-gold-3',
      collector: 'bg-arc-info-dim text-arc-info',
      institutional: 'bg-arc-warning-dim text-arc-warning',
      curator: 'bg-arc-danger-dim text-arc-danger',
      lab_technician: 'bg-arc-info-dim text-arc-info',
    };
    return (
      <span className={`px-2 py-1 text-xs font-semibold rounded-full ${colors[role]}`}>
        {role.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase())}
      </span>
    );
  };

  const filteredUsers = users.filter((user) =>
    user.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    user.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow p-6">
      <div className="mb-6">
        <h2 className="text-xl font-bold mb-4">User Management</h2>

        {/* Filters */}
        <div className="flex flex-wrap gap-4 mb-4">
          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Role</label>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Roles</option>
              <option value="artist">Artists</option>
              <option value="collector">Collectors</option>
              <option value="institutional">Institutional</option>
              <option value="curator">Curators</option>
              <option value="lab_technician">Lab Technicians</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Status</label>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            >
              <option value="all">All Status</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          <div className="flex-1">
            <label className="block text-sm font-medium text-arc-text-2 mb-2">Search</label>
            <input
              type="text"
              placeholder="Search by name or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full px-3 py-2 border border-arc-border-2 rounded-md focus:outline-none focus:ring-2 focus:ring-arc-gold-1"
            />
          </div>
        </div>
      </div>

      {/* User Table */}
      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <div className="animate-spin h-8 w-8 border-4 border-arc-info border-t-transparent rounded-full"></div>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="text-center py-12 text-arc-text-3">
          No users found
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-arc-border-1">
            <thead className="bg-arc-bg-1">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  User
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Role
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Joined
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Last Login
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-arc-text-3 uppercase tracking-wider">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="bg-arc-bg-2 divide-y divide-arc-border-1">
              {filteredUsers.map((user) => (
                <tr key={user.id} className="hover:bg-arc-bg-1">
                  <td className="px-4 py-4 whitespace-nowrap">
                    <div>
                      <div className="text-sm font-medium text-arc-text-1">{user.name}</div>
                      <div className="text-sm text-arc-text-3">{user.email}</div>
                    </div>
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    {getRoleBadge(user.identity_type)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap">
                    {getStatusBadge(user.status)}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-3">
                    {new Date(user.created_at).toLocaleDateString()}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm text-arc-text-3">
                    {user.last_login
                      ? new Date(user.last_login).toLocaleDateString()
                      : 'Never'}
                  </td>
                  <td className="px-4 py-4 whitespace-nowrap text-sm">
                    <button
                      onClick={() => setSelectedUser(user)}
                      className="text-arc-info hover:text-arc-info font-medium"
                    >
                      View Details
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* User Details Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedUser(null)}
        >
          <div
            className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] max-w-2xl w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-bold">User Details</h3>
              <button
                onClick={() => setSelectedUser(null)}
                className="text-arc-text-3 hover:text-arc-text-2"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <p className="text-sm font-medium text-arc-text-2">Name</p>
                <p className="text-sm text-arc-text-1">{selectedUser.name}</p>
              </div>

              <div>
                <p className="text-sm font-medium text-arc-text-2">Email</p>
                <p className="text-sm text-arc-text-1">{selectedUser.email}</p>
              </div>

              <div>
                <p className="text-sm font-medium text-arc-text-2">Role</p>
                {getRoleBadge(selectedUser.identity_type)}
              </div>

              <div>
                <p className="text-sm font-medium text-arc-text-2">Status</p>
                {getStatusBadge(selectedUser.status)}
              </div>

              <div>
                <p className="text-sm font-medium text-arc-text-2">Verified</p>
                <p className="text-sm text-arc-text-1">{selectedUser.verified ? 'Yes' : 'No'}</p>
              </div>

              <div className="pt-4 border-t border-arc-border-1">
                <p className="text-sm font-medium text-arc-text-2 mb-3">Actions</p>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      onUserAction?.(selectedUser.id, 'suspend');
                      setSelectedUser(null);
                    }}
                    className="px-4 py-2 bg-arc-danger text-white rounded-[var(--arc-radius-button)] hover:bg-arc-danger font-medium text-sm"
                  >
                    Suspend User
                  </button>
                  <button
                    onClick={() => {
                      onUserAction?.(selectedUser.id, 'reset_password');
                      setSelectedUser(null);
                    }}
                    className="px-4 py-2 bg-arc-warning text-white rounded-[var(--arc-radius-button)] hover:bg-arc-warning font-medium text-sm"
                  >
                    Reset Password
                  </button>
                  <button
                    onClick={() => {
                      onUserAction?.(selectedUser.id, 'view_activity');
                      setSelectedUser(null);
                    }}
                    className="px-4 py-2 bg-arc-info text-white rounded-[var(--arc-radius-button)] hover:bg-arc-info font-medium text-sm"
                  >
                    View Activity
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
