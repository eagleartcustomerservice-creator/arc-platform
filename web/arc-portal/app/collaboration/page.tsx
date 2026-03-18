'use client';

/**
 * Collaboration Demo Page
 *
 * Showcase real-time collaboration features
 */

import { CollaborativeEditor } from '../../components/CollaborativeEditor';

export default function CollaborationPage() {
  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8">
      {/* Header */}
      <div>
        <h1 className="text-3xl font-bold text-arc-text-1">Team Collaboration</h1>
        <p className="text-arc-text-2 mt-2">
          Work together in real-time with your team members
        </p>
      </div>

      {/* Features Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-gradient-to-br from-arc-info-dim to-arc-info-dim rounded-[var(--arc-radius-button)] p-6 border border-arc-info">
          <div className="text-3xl mb-3">👥</div>
          <h3 className="font-semibold text-arc-text-1 mb-2">Live Presence</h3>
          <p className="text-sm text-arc-text-2">
            See who's online and what they're working on in real-time
          </p>
        </div>

        <div className="bg-gradient-to-br from-arc-success-dim to-arc-success-dim rounded-[var(--arc-radius-button)] p-6 border border-arc-success">
          <div className="text-3xl mb-3">🖱️</div>
          <h3 className="font-semibold text-arc-text-1 mb-2">Live Cursors</h3>
          <p className="text-sm text-arc-text-2">
            Track cursor movements to see where team members are focused
          </p>
        </div>

        <div className="bg-gradient-to-br from-arc-gold-dim to-arc-gold-dim rounded-[var(--arc-radius-button)] p-6 border border-arc-gold-border">
          <div className="text-3xl mb-3">✍️</div>
          <h3 className="font-semibold text-arc-text-1 mb-2">Collaborative Editing</h3>
          <p className="text-sm text-arc-text-2">
            Edit documents together with automatic conflict resolution
          </p>
        </div>
      </div>

      {/* Collaborative Editor Demo */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card-hover)] border border-arc-border-1 p-6">
        <div className="mb-6">
          <h2 className="text-xl font-bold text-arc-text-1 mb-2">Shared Document Editor</h2>
          <p className="text-sm text-arc-text-2">
            Try editing this document. In production, you'll see other team members' changes in real-time.
          </p>
        </div>

        <CollaborativeEditor
          initialContent={`# Team Meeting Notes - Q1 Planning

## Attendees
- Sarah Chen (Product)
- Mike Johnson (Engineering)
- Emily Rodriguez (Design)

## Agenda
1. Review Q4 metrics
2. Define Q1 goals
3. Resource allocation
4. Timeline planning

## Notes
(Start typing here...)
`}
          onSave={(content) => {
            console.log('Document saved:', content);
          }}
        />
      </div>

      {/* Activity Feed */}
      <div className="bg-arc-bg-2 rounded-[var(--arc-radius-button)] shadow-[var(--arc-shadow-card-hover)] border border-arc-border-1 p-6">
        <h2 className="text-xl font-bold text-arc-text-1 mb-4">Recent Collaboration Activity</h2>

        <div className="space-y-3">
          {[
            {
              user: 'Sarah Chen',
              action: 'edited',
              target: 'User Management document',
              time: '2 minutes ago',
              color: '#3b82f6',
            },
            {
              user: 'Mike Johnson',
              action: 'commented on',
              target: 'Financial Report Q1',
              time: '15 minutes ago',
              color: '#10b981',
            },
            {
              user: 'Emily Rodriguez',
              action: 'shared',
              target: 'Design System Guidelines',
              time: '1 hour ago',
              color: '#f59e0b',
            },
            {
              user: 'Sarah Chen',
              action: 'created',
              target: 'Marketing Strategy document',
              time: '2 hours ago',
              color: '#3b82f6',
            },
          ].map((activity, idx) => (
            <div key={idx} className="flex items-start gap-3 p-3 rounded-[var(--arc-radius-button)] hover:bg-arc-bg-1 transition-colors">
              <div
                className="h-8 w-8 rounded-full flex items-center justify-center text-white text-xs font-semibold flex-shrink-0"
                style={{ backgroundColor: activity.color }}
              >
                {activity.user.split(' ').map(n => n[0]).join('')}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm text-arc-text-1">
                  <span className="font-semibold">{activity.user}</span> {activity.action}{' '}
                  <span className="font-medium text-arc-info">{activity.target}</span>
                </p>
                <p className="text-xs text-arc-text-3 mt-0.5">{activity.time}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Integration Info */}
      <div className="bg-arc-gold-dim rounded-[var(--arc-radius-button)] p-6 border border-arc-gold-border">
        <h3 className="font-semibold text-arc-gold-3 mb-2">🔌 Integration Ready</h3>
        <p className="text-sm text-arc-gold-3">
          In production, these features integrate with WebSocket connections for real-time updates.
          Currently showing simulated activity for demonstration purposes.
        </p>
      </div>
    </div>
  );
}
