import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';

vi.mock('../../hooks/useCortexChat', () => ({
  useCortexChat: vi.fn(),
}));
vi.mock('../../lib/personalAI/useAIChat', () => ({
  useAIChat: vi.fn(),
}));

import { useCortexChat } from '../../hooks/useCortexChat';
import { useAIChat } from '../../lib/personalAI/useAIChat';
import { PersonalAISidebar } from '../../components/PersonalAISidebar';

const mockChat = useCortexChat as ReturnType<typeof vi.fn>;
const mockAIChat = useAIChat as ReturnType<typeof vi.fn>;

const defaultChat = {
  messages: [], isStreaming: false, currentStream: '',
  sendMessage: vi.fn(), confirmAction: vi.fn(), cancelAction: vi.fn(),
  sessionId: null, sessions: [], loadSession: vi.fn(),
  newChat: vi.fn(), deleteSession: vi.fn(), refreshSessions: vi.fn(),
};

const defaultAIChat = {
  messages: [], alerts: [], sending: false, error: null,
  sendMessage: vi.fn(), dismissAlert: vi.fn(),
  triggerScan: vi.fn(), clearConversation: vi.fn(),
};

beforeEach(() => {
  mockChat.mockReturnValue(defaultChat);
  mockAIChat.mockReturnValue(defaultAIChat);
});

describe('PersonalAISidebar', () => {
  it('renders without crashing', () => {
    render(<PersonalAISidebar activeTab="calendar" />);
    expect(screen.getByText('Cortex AI')).toBeInTheDocument();
  });

  it('shows calendar chips when activeTab is calendar', () => {
    render(<PersonalAISidebar activeTab="calendar" />);
    expect(screen.getByText('📅 Create event')).toBeInTheDocument();
  });

  it('shows email chips when activeTab is email', () => {
    render(<PersonalAISidebar activeTab="email" />);
    expect(screen.getByText('✉️ Compose email')).toBeInTheDocument();
  });

  it('shows notes chips when activeTab is notes', () => {
    render(<PersonalAISidebar activeTab="notes" />);
    expect(screen.getByText('📝 New note')).toBeInTheDocument();
  });

  it('sends message when chip is clicked', () => {
    render(<PersonalAISidebar activeTab="calendar" />);
    fireEvent.click(screen.getByText('📅 Create event'));
    expect(defaultChat.sendMessage).toHaveBeenCalledWith('Create a calendar event for me');
  });

  it('shows critical alert banner', () => {
    mockAIChat.mockReturnValue({
      ...defaultAIChat,
      alerts: [{ id: 'a1', type: 'rule', message: 'Grocery over budget', severity: 'critical', created_at: '', dismissed: false }],
    });
    render(<PersonalAISidebar activeTab="finance" />);
    expect(screen.getByText('Grocery over budget')).toBeInTheDocument();
  });

  it('hides notifications section when no alerts', () => {
    render(<PersonalAISidebar activeTab="calendar" />);
    expect(screen.queryByText('Notifications')).not.toBeInTheDocument();
  });

  it('toggles all actions grid on button click', () => {
    render(<PersonalAISidebar activeTab="calendar" />);
    const btn = screen.getByText(/All actions/);
    fireEvent.click(btn);
    expect(screen.getByText('All Actions')).toBeInTheDocument();
  });
});
