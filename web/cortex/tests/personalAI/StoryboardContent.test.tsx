import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';
import { StoryboardContent } from '../../components/StoryboardContent';
import type { CanvasItem } from '../../lib/personalAI/client';

const makeEntry = (overrides: Partial<CanvasItem> = {}): CanvasItem => ({
  output_id: 'out1',
  session_id: 'sess1abc',
  summary: 'Test summary',
  formalized: 'Detailed formalized output here.',
  diagram_spec: null,
  template: null,
  code_spec: null,
  card_state: 'ASSEMBLED',
  source_domains: ['WORK', 'PERSONAL'],
  received_at: '2026-04-09T00:04:00Z',
  ...overrides,
});

describe('StoryboardContent', () => {
  it('shows empty state when entries is empty', () => {
    render(<StoryboardContent entries={[]} />);
    expect(screen.getByText(/No sessions committed yet/i)).toBeInTheDocument();
  });

  it('renders one card per entry', () => {
    const entries = [
      makeEntry({ output_id: 'out1', summary: 'First synthesis' }),
      makeEntry({ output_id: 'out2', summary: 'Second synthesis' }),
    ];
    render(<StoryboardContent entries={entries} />);
    expect(screen.getByText('First synthesis')).toBeInTheDocument();
    expect(screen.getByText('Second synthesis')).toBeInTheDocument();
  });

  it('renders source domain tags', () => {
    render(<StoryboardContent entries={[makeEntry()]} />);
    expect(screen.getByText('WORK')).toBeInTheDocument();
    expect(screen.getByText('PERSONAL')).toBeInTheDocument();
  });

  it('renders session prefix (first 8 chars of session_id)', () => {
    render(<StoryboardContent entries={[makeEntry({ session_id: 'abcdefgh1234' })]} />);
    expect(screen.getByText('abcdefgh')).toBeInTheDocument();
  });

  it('renders formalized text', () => {
    render(<StoryboardContent entries={[makeEntry()]} />);
    expect(screen.getByText('Detailed formalized output here.')).toBeInTheDocument();
  });

  it('renders raw received_at string when date is unparseable', () => {
    render(<StoryboardContent entries={[makeEntry({ received_at: 'not-a-date' })]} />);
    expect(screen.getByText('not-a-date')).toBeInTheDocument();
  });
});
