import { fireEvent, render, screen } from '@testing-library/react';
import React from 'react';
import { describe, expect, it } from 'vitest';

import { MultiCombobox } from '../../src/multi-combobox';

Element.prototype.scrollIntoView ??= () => {};

describe('multi-combobox', () => {
  it.each(['single', 'multiple'] as const)(
    'shows unresolved %s values until their options load',
    (selectionMode) => {
      const values = selectionMode === 'single' ? ['cn-east'] : ['cn-east', 'north'];
      const { rerender } = render(
        <MultiCombobox
          selectionMode={selectionMode}
          value={values}
          options={[{ value: 'north', label: 'North' }]}
        />,
      );

      expect(screen.getByRole('combobox').textContent).toContain('cn-east');
      if (selectionMode === 'multiple') {
        expect(screen.getByRole('combobox').textContent).toContain('North');
      }

      rerender(
        <MultiCombobox
          selectionMode={selectionMode}
          value={values}
          options={[
            { value: 'north', label: 'North' },
            { value: 'cn-east', label: '华东' },
          ]}
        />,
      );

      expect(screen.getByRole('combobox').textContent).toContain('华东');
      expect(screen.getByRole('combobox').textContent).not.toContain('cn-east');
    },
  );

  it('uses compact horizontal padding for the default searchable trigger', () => {
    render(
      <MultiCombobox
        options={[{ value: 'editor', label: 'Editor' }]}
        selectionMode="single"
        value={['editor']}
      />,
    );

    const trigger = screen.getByRole('combobox');

    expect(trigger.className).toContain('justify-start');
    expect(trigger.className).toContain('px-1.5');
    expect(trigger.className).toContain('py-2');

    const [selectedContent, controls] = Array.from(trigger.children);
    expect(selectedContent?.className).not.toContain('flex-1');
    expect(controls?.className).toContain('ml-auto');
    expect(controls?.className).not.toContain('-mr-1');
  });

  it('matches selected trigger text size with the searchable options', () => {
    render(
      <MultiCombobox
        options={[{ value: 'frontend', label: 'Frontend' }]}
        selectionMode="single"
        value={['frontend']}
      />,
    );

    const badge = screen.getByText('Frontend').closest('[data-slot="badge"]');

    if (!badge) {
      throw new Error('Selected option badge was not rendered');
    }

    expect(badge.className).toContain('text-sm');
  });

  it('shows a pointer only on actionable dropdown rows', () => {
    const options = [
      { value: 'admin', label: 'Admin' },
      { value: 'editor', label: 'Editor', disabled: true },
    ];
    const { rerender } = render(<MultiCombobox options={options} value={['admin']} />);
    fireEvent.click(screen.getByRole('combobox'));

    const option = (name: string) => screen.getByRole('option', { name });
    expect(option('Admin').classList.contains('cursor-pointer')).toBe(true);
    expect(option('Editor').classList.contains('cursor-pointer')).toBe(false);
    expect(option('Clear selection').classList.contains('cursor-pointer')).toBe(true);

    rerender(<MultiCombobox options={options} value={['admin']} readOnly />);
    expect(option('Admin').classList.contains('cursor-pointer')).toBe(false);
  });

  it('moves focus while keeping the selected single option highlighted', () => {
    render(
      <MultiCombobox
        options={[
          { value: 'admin', label: 'Admin' },
          { value: 'editor', label: 'Editor' },
          { value: 'viewer', label: 'Viewer' },
        ]}
        selectionMode="single"
        value={['editor']}
      />,
    );

    fireEvent.click(screen.getByRole('combobox'));

    const adminOption = screen.getByRole('option', { name: 'Admin' });
    const editorOption = screen.getByRole('option', { name: 'Editor' });

    expect(adminOption.getAttribute('data-selected')).toBe('false');
    expect(editorOption.getAttribute('data-selected')).toBe('true');

    fireEvent.pointerMove(adminOption);

    expect(adminOption.getAttribute('data-selected')).toBe('true');
    expect(adminOption.classList.contains('data-[selected=true]:bg-primary/10')).toBe(
      true,
    );
    expect(editorOption.getAttribute('data-selected')).toBe('false');
    expect(editorOption.className.split(/\s+/u)).toContain('bg-accent');
    expect(editorOption.getAttribute('data-current')).toBe('true');
    expect(adminOption.getAttribute('data-current')).toBeNull();
    expect(editorOption.querySelector('svg')?.getAttribute('class')).toContain(
      'opacity-100',
    );
    expect(adminOption.querySelector('svg')?.getAttribute('class')).toContain(
      'opacity-0',
    );

    fireEvent.keyDown(screen.getByPlaceholderText('Search...'), { key: 'ArrowDown' });
    expect(editorOption.getAttribute('data-selected')).toBe('true');
    expect(adminOption.getAttribute('data-selected')).toBe('false');
  });

  it('uses checkboxes to mark multiple selections without persistent row highlights', () => {
    render(
      <MultiCombobox
        options={[
          { value: 'shopify', label: 'Shopify' },
          { value: 'tiktok', label: 'TikTok Shop' },
          { value: 'woocommerce', label: 'WooCommerce' },
        ]}
        selectionMode="multiple"
        value={['tiktok', 'woocommerce']}
      />,
    );

    fireEvent.click(screen.getByRole('combobox'));

    for (const name of ['TikTok Shop', 'WooCommerce']) {
      const option = screen.getByRole('option', { name });
      expect(option.getAttribute('data-current')).toBe('true');
      expect(option.className.split(/\s+/u)).not.toContain('bg-accent');
      expect(option.className.split(/\s+/u)).not.toContain('font-medium');
      const check = option.querySelector('svg');
      expect(check?.getAttribute('class')).toContain('text-primary-foreground');
      expect(check?.getAttribute('class')).toContain('opacity-100');
      expect(check?.parentElement?.className.split(/\s+/u)).toContain('bg-primary');
    }

    const shopify = screen.getByRole('option', { name: 'Shopify' });
    expect(shopify.getAttribute('data-current')).toBeNull();
    expect(shopify.querySelector('svg')?.getAttribute('class')).toContain('opacity-0');
    fireEvent.pointerMove(shopify);
    expect(shopify.getAttribute('data-selected')).toBe('true');
    expect(
      screen.getByRole('option', { name: 'TikTok Shop' }).getAttribute('data-selected'),
    ).toBe('false');
  });

  it('keeps full labels available for truncated selected and option values', () => {
    const label = 'Backend platform and infrastructure operations';

    render(
      <MultiCombobox
        options={[
          { value: 'frontend', label: 'Frontend' },
          { value: 'backend-platform', label },
        ]}
        value={['frontend', 'backend-platform']}
      />,
    );

    const shortBadge = screen.getByText('Frontend').closest('[data-slot="badge"]');
    const badge = screen.getByText(label).closest('[data-slot="badge"]');

    if (!shortBadge || !badge) {
      throw new Error('Selected option badge was not rendered');
    }

    expect(shortBadge.className.split(/\s+/u)).toContain('shrink-0');
    expect(badge.getAttribute('title')).toBe(label);
    expect(badge.className.split(/\s+/u)).toContain('shrink');
    expect(badge.className).toContain('min-w-0');

    fireEvent.click(screen.getByRole('combobox'));

    const option = screen.getByRole('option', { name: label });
    expect(option.getAttribute('title')).toBe(label);
  });

  it.each(['sheet-content', 'dialog-content'])(
    'portals its popover directly into the nearest %s',
    async (contentSlot) => {
      const { container } = render(
        <div data-slot={contentSlot}>
          <MultiCombobox options={[{ value: 'option-1', label: 'Option 1' }]} />
        </div>,
      );

      fireEvent.click(screen.getByRole('combobox'));

      const popover = await screen.findByRole('dialog');
      const popperWrapper = popover.closest('[data-radix-popper-content-wrapper]');

      expect(popperWrapper?.parentElement).toBe(container.firstElementChild);
    },
  );
});
