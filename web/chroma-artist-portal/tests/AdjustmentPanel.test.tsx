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
      params={{ blackPoint: 0, whitePoint: 255, gamma: 1.0, outputBlack: 0, outputWhite: 255 }}
      onChange={vi.fn()}
    />);
    expect(screen.getByText('Black Point')).toBeInTheDocument();
    expect(screen.getByText('White Point')).toBeInTheDocument();
    expect(screen.getByText('Gamma')).toBeInTheDocument();
    expect(screen.getByText('Output Black')).toBeInTheDocument();
    expect(screen.getByText('Output White')).toBeInTheDocument();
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
    expect(onChange).toHaveBeenCalledWith({ hue: 45, saturation: 0, lightness: 0 });
  });

  it('renders Shadows, Midtones, Highlights for color_balance type', () => {
    render(<AdjustmentPanel
      type="color_balance"
      params={{ shadows: [0, 0, 0], midtones: [0, 0, 0], highlights: [0, 0, 0] }}
      onChange={vi.fn()}
    />);
    expect(screen.getByText('shadows')).toBeInTheDocument();
    expect(screen.getByText('midtones')).toBeInTheDocument();
    expect(screen.getByText('highlights')).toBeInTheDocument();
  });

  it('calls onChange with updated tuple when color_balance channel changes', () => {
    const onChange = vi.fn();
    render(<AdjustmentPanel
      type="color_balance"
      params={{ shadows: [0, 0, 0], midtones: [0, 0, 0], highlights: [0, 0, 0] }}
      onChange={onChange}
    />);
    const sliders = screen.getAllByRole('slider');
    fireEvent.change(sliders[0], { target: { value: '50' } }); // shadows R
    expect(onChange).toHaveBeenCalledWith({
      shadows: [50, 0, 0], midtones: [0, 0, 0], highlights: [0, 0, 0],
    });
  });

  it('renders curves-editor for curves type', () => {
    render(<AdjustmentPanel
      type="curves"
      params={{
        composite: [[0, 0], [255, 255]],
        r: [[0, 0], [255, 255]],
        g: [[0, 0], [255, 255]],
        b: [[0, 0], [255, 255]],
      }}
      onChange={vi.fn()}
    />);
    expect(screen.getByTestId('curves-editor')).toBeInTheDocument();
  });
});
