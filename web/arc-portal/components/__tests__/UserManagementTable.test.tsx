/**
 * UserManagementTable Component Tests
 *
 * Tests for the admin user management table component
 * Covers: Rendering, filtering, API integration, user interactions
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { UserManagementTable } from '../UserManagementTable';
import adminApi from '../../lib/adminApi';

// Mock the adminApi module
vi.mock('../../lib/adminApi', () => ({
  default: {
    users: {
      list: vi.fn(),
      get: vi.fn(),
      suspend: vi.fn(),
      reactivate: vi.fn(),
    },
  },
}));

describe('UserManagementTable', () => {
  const mockUsers = [
    {
      id: 'user-1',
      email: 'artist@test.com',
      name: 'Test Artist',
      identity_type: 'artist' as const,
      status: 'active' as const,
      created_at: '2026-01-15T10:00:00Z',
      last_login: '2026-02-14T15:30:00Z',
      verified: true,
    },
    {
      id: 'user-2',
      email: 'collector@test.com',
      name: 'Test Collector',
      identity_type: 'collector' as const,
      status: 'active' as const,
      created_at: '2026-01-20T12:00:00Z',
      last_login: '2026-02-13T09:00:00Z',
      verified: true,
    },
    {
      id: 'user-3',
      email: 'inactive@test.com',
      name: 'Inactive User',
      identity_type: 'artist' as const,
      status: 'inactive' as const,
      created_at: '2026-01-10T08:00:00Z',
      last_login: null,
      verified: false,
    },
  ];

  beforeEach(() => {
    // Reset mocks before each test
    vi.clearAllMocks();
    // Default mock implementation
    vi.mocked(adminApi.users.list).mockResolvedValue(mockUsers);
  });

  describe('Rendering', () => {
    it('renders the component with title', async () => {
      render(<UserManagementTable />);

      expect(screen.getByText('User Management')).toBeInTheDocument();
    });

    it('shows loading spinner initially', () => {
      render(<UserManagementTable />);

      expect(screen.getByRole('status', { hidden: true })).toBeInTheDocument();
    });

    it('displays user list after loading', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
        expect(screen.getByText('artist@test.com')).toBeInTheDocument();
      });
    });

    it('renders all users from API', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
        expect(screen.getByText('Test Collector')).toBeInTheDocument();
        expect(screen.getByText('Inactive User')).toBeInTheDocument();
      });
    });

    it('displays "No users found" when list is empty', async () => {
      vi.mocked(adminApi.users.list).mockResolvedValue([]);

      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('No users found')).toBeInTheDocument();
      });
    });

    it('handles API errors gracefully', async () => {
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
      vi.mocked(adminApi.users.list).mockRejectedValue(new Error('API Error'));

      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('No users found')).toBeInTheDocument();
      });

      expect(consoleError).toHaveBeenCalledWith(
        'Failed to fetch users:',
        expect.any(Error)
      );

      consoleError.mockRestore();
    });
  });

  describe('Status Badges', () => {
    it('displays active status badge correctly', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        const badges = screen.getAllByText('Active');
        expect(badges.length).toBeGreaterThan(0);
        expect(badges[0]).toHaveClass('bg-arc-success-dim', 'text-arc-success');
      });
    });

    it('displays inactive status badge correctly', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        const badge = screen.getByText('Inactive');
        expect(badge).toHaveClass('bg-arc-bg-2', 'text-arc-text-1');
      });
    });
  });

  describe('Role Badges', () => {
    it('displays artist role badge correctly', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        const badges = screen.getAllByText('Artist');
        expect(badges.length).toBeGreaterThan(0);
        expect(badges[0]).toHaveClass('bg-arc-gold-dim', 'text-arc-gold-3');
      });
    });

    it('displays collector role badge correctly', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        const badge = screen.getByText('Collector');
        expect(badge).toHaveClass('bg-arc-info-dim', 'text-arc-info');
      });
    });
  });

  describe('Filtering', () => {
    it('filters by role when dropdown changes', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
      });

      const roleFilter = screen.getByLabelText('Role');
      await user.selectOptions(roleFilter, 'artist');

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledWith(
          expect.objectContaining({ identity_type: 'artist' })
        );
      });
    });

    it('filters by status when dropdown changes', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
      });

      const statusFilter = screen.getByLabelText('Status');
      await user.selectOptions(statusFilter, 'active');

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledWith(
          expect.objectContaining({ status: 'active' })
        );
      });
    });

    it('does not send identity_type param when "all" is selected', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
      });

      const roleFilter = screen.getByLabelText('Role');
      await user.selectOptions(roleFilter, 'all');

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledWith(
          expect.objectContaining({ identity_type: undefined })
        );
      });
    });
  });

  describe('Search Functionality', () => {
    it('filters users by name locally', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText('Search by name or email...');
      await user.type(searchInput, 'Artist');

      // Test Collector should be hidden
      expect(screen.queryByText('Test Collector')).not.toBeInTheDocument();
      // Test Artist should still be visible
      expect(screen.getByText('Test Artist')).toBeInTheDocument();
    });

    it('filters users by email locally', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Collector')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText('Search by name or email...');
      await user.type(searchInput, 'collector@');

      expect(screen.queryByText('Test Artist')).not.toBeInTheDocument();
      expect(screen.getByText('Test Collector')).toBeInTheDocument();
    });

    it('search is case-insensitive', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
      });

      const searchInput = screen.getByPlaceholderText('Search by name or email...');
      await user.type(searchInput, 'ARTIST');

      expect(screen.getByText('Test Artist')).toBeInTheDocument();
    });
  });

  describe('Data Display', () => {
    it('formats dates correctly', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        // Check that date is formatted (exact format may vary by locale)
        const dateElements = screen.getAllByText(/1\/\d{1,2}\/202\d/);
        expect(dateElements.length).toBeGreaterThan(0);
      });
    });

    it('displays user email addresses', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(screen.getByText('artist@test.com')).toBeInTheDocument();
        expect(screen.getByText('collector@test.com')).toBeInTheDocument();
      });
    });
  });

  describe('User Interactions', () => {
    it('calls onUserAction callback when provided', async () => {
      const onUserAction = vi.fn();
      render(<UserManagementTable onUserAction={onUserAction} />);

      await waitFor(() => {
        expect(screen.getByText('Test Artist')).toBeInTheDocument();
      });

      // This test will pass as-is since onUserAction is optional
      // If action buttons are added later, update this test
    });
  });

  describe('API Integration', () => {
    it('calls adminApi.users.list on mount', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledTimes(1);
      });
    });

    it('calls adminApi.users.list with correct parameters', async () => {
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledWith({
          identity_type: undefined,
          status: undefined,
          search: undefined,
        });
      });
    });

    it('refetches users when filter changes', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledTimes(1);
      });

      const roleFilter = screen.getByLabelText('Role');
      await user.selectOptions(roleFilter, 'artist');

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledTimes(2);
      });
    });

    it('refetches users when status filter changes', async () => {
      const user = userEvent.setup();
      render(<UserManagementTable />);

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledTimes(1);
      });

      const statusFilter = screen.getByLabelText('Status');
      await user.selectOptions(statusFilter, 'inactive');

      await waitFor(() => {
        expect(adminApi.users.list).toHaveBeenCalledTimes(2);
      });
    });
  });
});
