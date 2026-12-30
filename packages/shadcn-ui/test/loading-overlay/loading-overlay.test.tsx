import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { LoadingOverlay } from '../../src/loading-overlay';

afterEach(cleanup);

describe('loading overlay indicator', () => {
  it('keeps the default spinner when no indicator is provided', () => {
    render(<LoadingOverlay show />);
    const status = screen.getByRole('status');
    expect(status.querySelector('[data-slot="loading-overlay-spinner"]')).toBeTruthy();
    expect(status.textContent).toContain('Loading, please wait...');
  });

  it('provides a loading label for a decorative indicator without a message', () => {
    const { rerender } = render(
      <LoadingOverlay show indicator={<svg aria-hidden="true" />} />,
    );
    const status = screen.getByRole('status', { name: 'Loading, please wait...' });
    expect(status.textContent).toBe('');

    rerender(<LoadingOverlay show indicator={null} />);
    expect(screen.getByRole('status', { name: 'Loading, please wait...' })).toBe(status);

    rerender(<LoadingOverlay show indicator={<span>Refreshing stores</span>} />);
    expect(status.textContent).toBe('Refreshing stores');
    expect(status.hasAttribute('aria-label')).toBe(false);
  });

  it('reserves the icon space and keeps the message while the indicator loads', () => {
    const { rerender } = render(
      <LoadingOverlay show size="sm" indicator={null} message="Loading orders" />,
    );
    const status = screen.getByRole('status');
    const message = screen.getByText('Loading orders');
    expect(status.hasAttribute('aria-label')).toBe(false);
    expect(message.previousElementSibling?.className).toBe('h-6 w-6');
    expect(status.querySelector('svg')).toBeNull();

    rerender(
      <LoadingOverlay
        show
        size="sm"
        indicator={<img alt="Logo" />}
        message="Loading orders"
      />,
    );
    expect(screen.getByText('Loading orders')).toBe(message);
    expect(message.previousElementSibling).toBe(screen.getByRole('img'));
    expect(status.querySelector('[data-slot="loading-overlay-spinner"]')).toBeNull();
  });
});
