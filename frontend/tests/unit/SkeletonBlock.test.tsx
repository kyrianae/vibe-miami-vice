import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import SkeletonBlock from '../../src/components/SkeletonBlock';

describe('SkeletonBlock', () => {
  it('renders the requested number of skeleton bars', () => {
    const { container } = render(<SkeletonBlock count={3} />);
    expect(container.querySelectorAll('.skeleton-block')).toHaveLength(3);
  });

  it('defaults to a single bar', () => {
    const { container } = render(<SkeletonBlock />);
    expect(container.querySelectorAll('.skeleton-block')).toHaveLength(1);
  });
});
