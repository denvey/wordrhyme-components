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

  it('reserves the icon space and keeps the message while the indicator loads', () => {
    const { rerender } = render(
      <LoadingOverlay show size="sm" indicator={null} message="Loading orders" />,
    );
    const status = screen.getByRole('status');
    const message = screen.getByText('Loading orders');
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
