import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { ArcImage } from '../ArcImage';

describe('ArcImage', () => {
  // ── Basic Rendering ─────────────────────────────────────────────────

  it('renders image with src and alt', () => {
    render(<ArcImage src="https://cdn.arc.test/img.jpg" alt="Sunset painting" />);
    const img = screen.getByAltText('Sunset painting');
    expect(img).toBeInTheDocument();
    expect(img).toHaveAttribute('src', 'https://cdn.arc.test/img.jpg');
  });

  it('renders with alt text', () => {
    render(<ArcImage src="/test.jpg" alt="Test image" />);
    expect(screen.getByAltText('Test image')).toBeInTheDocument();
  });

  // ── Fallback / Error State ──────────────────────────────────────────

  it('shows artwork fallback when src is null', () => {
    render(<ArcImage src={null} alt="Missing art" />);
    expect(screen.getByRole('img', { name: 'Missing art' })).toBeInTheDocument();
    expect(screen.getByText('Artwork')).toBeInTheDocument();
  });

  it('shows artwork fallback when src is undefined', () => {
    render(<ArcImage alt="No source" />);
    expect(screen.getByText('Artwork')).toBeInTheDocument();
  });

  it('shows avatar fallback type', () => {
    render(<ArcImage src={null} alt="User photo" fallback="avatar" />);
    expect(screen.getByText('Profile')).toBeInTheDocument();
  });

  it('shows gallery fallback type', () => {
    render(<ArcImage src={null} alt="Gallery view" fallback="gallery" />);
    expect(screen.getByText('Gallery')).toBeInTheDocument();
  });

  it('shows token fallback type', () => {
    render(<ArcImage src={null} alt="NFT token" fallback="token" />);
    expect(screen.getByText('Token')).toBeInTheDocument();
  });

  it('shows no fallback when fallback="none"', () => {
    render(<ArcImage src={null} alt="Hidden" fallback="none" />);
    expect(screen.queryByText('Artwork')).not.toBeInTheDocument();
  });

  it('switches to fallback on image error', () => {
    render(<ArcImage src="https://broken.url/img.jpg" alt="Broken image" />);
    const img = screen.getByAltText('Broken image');
    fireEvent.error(img);
    expect(screen.getByText('Artwork')).toBeInTheDocument();
  });

  // ── Loading State ───────────────────────────────────────────────────

  it('shows shimmer skeleton while loading', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Loading" />);
    expect(container.querySelector('.arc-skeleton')).toBeInTheDocument();
  });

  it('hides skeleton after load', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Loading" />);
    const img = screen.getByAltText('Loading');
    fireEvent.load(img);
    expect(container.querySelector('.arc-skeleton')).not.toBeInTheDocument();
  });

  it('image becomes visible after load', () => {
    render(<ArcImage src="/test.jpg" alt="Fading in" />);
    const img = screen.getByAltText('Fading in');
    expect(img.className).toContain('opacity-0');
    fireEvent.load(img);
    expect(img.className).toContain('opacity-100');
  });

  // ── LQIP Placeholder ────────────────────────────────────────────────

  it('shows LQIP placeholder image when provided', () => {
    const lqip = 'data:image/jpeg;base64,/9j/placeholder';
    const { container } = render(<ArcImage src="/test.jpg" alt="LQIP test" placeholder={lqip} />);
    const blurImg = container.querySelector('img[aria-hidden="true"]');
    expect(blurImg).toBeInTheDocument();
    expect(blurImg).toHaveAttribute('src', lqip);
  });

  // ── Aspect Ratios ───────────────────────────────────────────────────

  it('applies square aspect ratio', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Square" aspect="square" />);
    expect(container.firstChild).toHaveClass('aspect-square');
  });

  it('applies 16:9 aspect ratio', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Wide" aspect="16:9" />);
    expect(container.firstChild).toHaveClass('aspect-video');
  });

  it('applies 4:3 aspect ratio', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Standard" aspect="4:3" />);
    expect(container.firstChild).toHaveClass('aspect-[4/3]');
  });

  // ── Object Fit ──────────────────────────────────────────────────────

  it('uses object-cover by default', () => {
    render(<ArcImage src="/test.jpg" alt="Cover" />);
    expect(screen.getByAltText('Cover').className).toContain('object-cover');
  });

  it('supports object-contain', () => {
    render(<ArcImage src="/test.jpg" alt="Contain" fit="contain" />);
    expect(screen.getByAltText('Contain').className).toContain('object-contain');
  });

  // ── Rounded Variants ────────────────────────────────────────────────

  it('applies card rounding by default', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Rounded" />);
    expect((container.firstChild as HTMLElement).className).toContain('rounded-');
  });

  it('applies full rounding (circle)', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Circle" rounded="full" />);
    expect(container.firstChild).toHaveClass('rounded-full');
  });

  // ── Priority Loading ────────────────────────────────────────────────

  it('uses lazy loading by default', () => {
    render(<ArcImage src="/test.jpg" alt="Lazy" />);
    expect(screen.getByAltText('Lazy')).toHaveAttribute('loading', 'lazy');
  });

  it('uses eager loading when priority is set', () => {
    render(<ArcImage src="/test.jpg" alt="Eager" priority />);
    expect(screen.getByAltText('Eager')).toHaveAttribute('loading', 'eager');
  });

  it('sets fetchPriority high when priority is set', () => {
    render(<ArcImage src="/test.jpg" alt="Priority" priority />);
    expect(screen.getByAltText('Priority')).toHaveAttribute('fetchPriority', 'high');
  });

  // ── Responsive srcSet ───────────────────────────────────────────────

  it('generates srcSet for CDN media URLs', () => {
    render(<ArcImage src="https://cdn.arc.test/media/image.jpg" alt="Responsive" />);
    const img = screen.getByAltText('Responsive');
    expect(img.getAttribute('srcset')).toContain('320w');
    expect(img.getAttribute('srcset')).toContain('1920w');
  });

  it('does not generate srcSet for non-media URLs', () => {
    render(<ArcImage src="https://example.com/photo.jpg" alt="External" />);
    const img = screen.getByAltText('External');
    expect(img.getAttribute('srcset')).toBeNull();
  });

  // ── Callbacks ───────────────────────────────────────────────────────

  it('calls onLoad callback', () => {
    const onLoad = vi.fn();
    render(<ArcImage src="/test.jpg" alt="Callback" onLoad={onLoad} />);
    fireEvent.load(screen.getByAltText('Callback'));
    expect(onLoad).toHaveBeenCalledTimes(1);
  });

  it('calls onError callback', () => {
    const onError = vi.fn();
    render(<ArcImage src="/broken.jpg" alt="Error" onError={onError} />);
    fireEvent.error(screen.getByAltText('Error'));
    expect(onError).toHaveBeenCalledTimes(1);
  });

  // ── Custom className ────────────────────────────────────────────────

  it('applies custom className', () => {
    const { container } = render(<ArcImage src="/test.jpg" alt="Custom" className="my-class" />);
    expect(container.firstChild).toHaveClass('my-class');
  });
});
