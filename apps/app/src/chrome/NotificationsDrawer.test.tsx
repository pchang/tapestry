import { render, screen, within } from '@testing-library/react';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import type { NotificationView } from '../data/client';
import { NotificationsDrawer } from './NotificationsDrawer';

// Done and Needs you in the notification drawer (design system spec 4.1; 5.1, Uses a problem class adds).
const notifications: NotificationView[] = [
  {
    notification: 'urn:n2',
    title: 'Northbridge query agent paused',
    message: 'It made more changes in an hour than its ceiling allows. It acts again only when a person resumes it.',
    status: 'warning',
    kind: 'needsYou',
    clearedBy: [{ method: 'urn:p:ResumeAgent', label: 'Resume' }],
    object: 'urn:AG-1',
    objectIdentifier: 'AG-1',
    at: '2026-12-25T10:00:00Z',
    read: false,
  },
  {
    notification: 'urn:n1',
    title: 'Run signal detection finished',
    message: 'Found 1 new signal.',
    status: 'succeeded',
    kind: 'done',
    run: 'urn:run1',
    object: 'urn:P-101',
    objectIdentifier: 'P-101',
    at: '2026-12-25T09:00:00Z',
    read: true,
  },
];

vi.mock('../notifications/NotificationsProvider', () => ({
  useNotifications: () => ({ notifications, unread: 1, changes: 0, markRead: async () => {}, refresh: () => {} }),
}));

describe('the notification drawer', () => {
  it('says which notifications are Done and which Need you, with what clears a Needs you', async () => {
    const { container } = render(<NotificationsDrawer onClose={() => {}} />);
    const [paused, finished] = within(screen.getByRole('list', { name: 'Notifications, newest first' })).getAllByRole('listitem');
    expect(within(paused).getByText('Needs you')).toBeTruthy();
    expect(within(paused).getByText('What clears it: Resume')).toBeTruthy();
    expect(within(paused).getByRole('heading', { level: 2 }).textContent).toContain('Needs you notification, unread:');
    expect(within(finished).getByText('Done')).toBeTruthy();
    expect(within(finished).queryByText(/What clears it/)).toBeNull();
    expect(within(finished).getByRole('heading', { level: 2 }).textContent).toContain('Done notification:');
    const results = await axe.run(container, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
    expect(results.violations.map((v) => v.id)).toEqual([]);
  });
});
