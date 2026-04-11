/// <reference types="@testing-library/jest-dom" />
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { AdjustmentPanel } from '../components/editor/AdjustmentPanel';

describe('AdjustmentPanel', () => {
  it('renders Hue slider for hue_sat type', () => {
    render(<AdjustmentPanel
      type="hue_sat"
      params={{ hue: 0, saturation: 0, lightness: 0 }}
      onChange={vi.fn()}
    />);
    expect(screen.getByText('Hue')).toBeInTheDocument();
    expect(screen.getByText('Saturation')).toBeInTheDocument();
    expect(screen.getByText('Lightness')).toBeInTheDocument();
  });

  it('renders Black Point and White Point for levels type', () => {
    render(<AdjustmentPanel
      type="levels"
      params={{ blackPoint: 0, whitePoint: 255, gamma: 1.0 }}
      onChange={vi.fn()}
    />);
    expect(screen.getByText('Black Point')).toBeInTheDocument();
    expect(screen.getByText('White Point')).toBeInTheDocument();
    expect(screen.getByText('Gamma')).toBeInTheDocument();
  });

  it('renders Brightness and Contrast for brightness_contrast type', () => {
    render(<AdjustmentPanel
      type="brightness_contrast"
      params={{ brightness: 0, contrast: 0 }}
      onChange={vi.fn()}
    />);
    expect(screen.getByText('Brightness')).toBeInTheDocument();
    expect(screen.getByText('Contrast')).toBeInTheDocument();
  });

  it('renders Vibrance and Saturation for vibrance type', () => {
    render(<AdjustmentPanel
      type="vibrance"
      params={{ vibrance: 0, saturation: 0 }}
      onChange={vi.fn()}
    />);
    expect(screen.getByText('Vibrance')).toBeInTheDocument();
    expect(screen.getByText('Saturation')).toBeInTheDocument();
  });

  it('calls onChange when a slider moves', () => {
    const onChange = vi.fn();
    render(<AdjustmentPanel
      type="hue_sat"
      params={{ hue: 0, saturation: 0, lightness: 0 }}
      onChange={onChange}
    />);
    const sliders = screen.getAllByRole('slider');
    fireEvent.change(sliders[0], { target: { value: '45' } });
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ hue: 45 }));
  });
});
