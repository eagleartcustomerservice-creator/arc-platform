import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { LineChart, BarChart, DonutChart, Sparkline, MiniBar, ChartLegend } from '../Chart';

// ── LineChart ─────────────────────────────────────────────────────────

describe('LineChart', () => {
  const series = [
    {
      name: 'Revenue',
      data: [
        { x: 1, y: 100 },
        { x: 2, y: 150 },
        { x: 3, y: 120 },
        { x: 4, y: 200 },
      ],
    },
  ];

  it('renders an SVG element', () => {
    const { container } = render(<LineChart series={series} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('has img role with accessible label', () => {
    render(<LineChart series={series} />);
    expect(screen.getByRole('img', { name: 'Line chart' })).toBeInTheDocument();
  });

  it('renders polyline for each series', () => {
    const { container } = render(<LineChart series={series} />);
    expect(container.querySelectorAll('polyline')).toHaveLength(1);
  });

  it('renders multiple series', () => {
    const multiSeries = [
      { name: 'Revenue', data: [{ x: 1, y: 100 }, { x: 2, y: 200 }] },
      { name: 'Expenses', data: [{ x: 1, y: 80 }, { x: 2, y: 120 }] },
    ];
    const { container } = render(<LineChart series={multiSeries} />);
    expect(container.querySelectorAll('polyline')).toHaveLength(2);
  });

  it('renders dots when showDots is true', () => {
    const { container } = render(<LineChart series={series} showDots />);
    expect(container.querySelectorAll('circle')).toHaveLength(4);
  });

  it('renders fill polygon when fill is true', () => {
    const { container } = render(<LineChart series={series} fill />);
    expect(container.querySelectorAll('polygon')).toHaveLength(1);
  });

  it('renders grid lines when showGrid is true', () => {
    const { container } = render(<LineChart series={series} showGrid />);
    const gridLines = container.querySelectorAll('line[stroke-dasharray]');
    expect(gridLines.length).toBeGreaterThan(0);
  });

  it('renders y-axis labels when showLabels is true', () => {
    const { container } = render(<LineChart series={series} showLabels />);
    const labels = container.querySelectorAll('text');
    expect(labels.length).toBeGreaterThan(0);
  });

  it('respects custom dimensions', () => {
    const { container } = render(<LineChart series={series} width={600} height={300} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '600');
    expect(svg).toHaveAttribute('height', '300');
  });
});

// ── BarChart ──────────────────────────────────────────────────────────

describe('BarChart', () => {
  const data = [
    { label: 'Jan', value: 100 },
    { label: 'Feb', value: 200 },
    { label: 'Mar', value: 150 },
  ];

  it('renders an SVG element', () => {
    const { container } = render(<BarChart data={data} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('has img role with accessible label', () => {
    render(<BarChart data={data} />);
    expect(screen.getByRole('img', { name: 'Bar chart' })).toBeInTheDocument();
  });

  it('renders a rect for each data point (vertical)', () => {
    const { container } = render(<BarChart data={data} />);
    expect(container.querySelectorAll('rect')).toHaveLength(3);
  });

  it('renders horizontal bars', () => {
    const { container } = render(<BarChart data={data} horizontal />);
    expect(container.querySelectorAll('rect')).toHaveLength(3);
  });

  it('renders value labels when showValues is true', () => {
    const { container } = render(<BarChart data={data} showValues />);
    // Value text elements
    const texts = container.querySelectorAll('text');
    expect(texts.length).toBeGreaterThan(3); // labels + values
  });

  it('renders category labels', () => {
    render(<BarChart data={data} />);
    expect(screen.getByText('Jan')).toBeInTheDocument();
    expect(screen.getByText('Feb')).toBeInTheDocument();
    expect(screen.getByText('Mar')).toBeInTheDocument();
  });

  it('renders with title tooltip on each bar', () => {
    const { container } = render(<BarChart data={data} />);
    const titles = container.querySelectorAll('title');
    expect(titles).toHaveLength(3);
  });
});

// ── DonutChart ────────────────────────────────────────────────────────

describe('DonutChart', () => {
  const data = [
    { label: 'Art', value: 60 },
    { label: 'Photography', value: 25 },
    { label: 'Sculpture', value: 15 },
  ];

  it('renders an SVG element', () => {
    const { container } = render(<DonutChart data={data} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('has img role with accessible label', () => {
    render(<DonutChart data={data} />);
    expect(screen.getByRole('img', { name: 'Donut chart' })).toBeInTheDocument();
  });

  it('renders a path for each segment', () => {
    const { container } = render(<DonutChart data={data} />);
    expect(container.querySelectorAll('path')).toHaveLength(3);
  });

  it('renders center label and value', () => {
    render(<DonutChart data={data} centerLabel="Total" centerValue="100" />);
    expect(screen.getByText('Total')).toBeInTheDocument();
    expect(screen.getByText('100')).toBeInTheDocument();
  });

  it('renders title tooltips with percentages', () => {
    const { container } = render(<DonutChart data={data} />);
    const titles = container.querySelectorAll('title');
    expect(titles).toHaveLength(3);
    // First segment should show ~60%
    expect(titles[0].textContent).toContain('60.0%');
  });

  it('respects custom size', () => {
    const { container } = render(<DonutChart data={data} size={200} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '200');
    expect(svg).toHaveAttribute('height', '200');
  });
});

// ── Sparkline ─────────────────────────────────────────────────────────

describe('Sparkline', () => {
  const data = [10, 25, 15, 30, 20, 35];

  it('renders an SVG element', () => {
    const { container } = render(<Sparkline data={data} />);
    expect(container.querySelector('svg')).toBeInTheDocument();
  });

  it('renders a polyline', () => {
    const { container } = render(<Sparkline data={data} />);
    expect(container.querySelector('polyline')).toBeInTheDocument();
  });

  it('renders fill polygon when fill is true', () => {
    const { container } = render(<Sparkline data={data} fill />);
    expect(container.querySelector('polygon')).toBeInTheDocument();
  });

  it('returns null for fewer than 2 data points', () => {
    const { container } = render(<Sparkline data={[5]} />);
    expect(container.innerHTML).toBe('');
  });

  it('respects custom dimensions', () => {
    const { container } = render(<Sparkline data={data} width={120} height={32} />);
    const svg = container.querySelector('svg');
    expect(svg).toHaveAttribute('width', '120');
    expect(svg).toHaveAttribute('height', '32');
  });
});

// ── MiniBar ───────────────────────────────────────────────────────────

describe('MiniBar', () => {
  it('renders a progress bar', () => {
    render(<MiniBar value={75} />);
    expect(screen.getByRole('progressbar')).toBeInTheDocument();
  });

  it('sets aria-valuenow correctly', () => {
    render(<MiniBar value={75} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');
  });

  it('clamps value between 0 and 100', () => {
    render(<MiniBar value={150} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
  });

  it('renders label text', () => {
    render(<MiniBar value={50} label="Upload progress" />);
    expect(screen.getByText('Upload progress')).toBeInTheDocument();
  });

  it('renders percentage text', () => {
    render(<MiniBar value={65} />);
    expect(screen.getByText('65%')).toBeInTheDocument();
  });

  it('hides value text when showValue is false', () => {
    render(<MiniBar value={65} showValue={false} />);
    expect(screen.queryByText('65%')).not.toBeInTheDocument();
  });

  it('uses custom max value', () => {
    render(<MiniBar value={50} max={200} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '25');
  });
});

// ── ChartLegend ───────────────────────────────────────────────────────

describe('ChartLegend', () => {
  const items = [
    { label: 'Revenue', color: 'var(--arc-gold-1)', value: '$12K' },
    { label: 'Costs', color: 'var(--arc-danger)', value: '$8K' },
  ];

  it('renders all legend items', () => {
    render(<ChartLegend items={items} />);
    expect(screen.getByText('Revenue')).toBeInTheDocument();
    expect(screen.getByText('Costs')).toBeInTheDocument();
  });

  it('renders values', () => {
    render(<ChartLegend items={items} />);
    expect(screen.getByText('$12K')).toBeInTheDocument();
    expect(screen.getByText('$8K')).toBeInTheDocument();
  });

  it('renders color dots', () => {
    const { container } = render(<ChartLegend items={items} />);
    const dots = container.querySelectorAll('.rounded-full');
    expect(dots).toHaveLength(2);
  });

  it('has list role for accessibility', () => {
    render(<ChartLegend items={items} />);
    expect(screen.getByRole('list', { name: 'Chart legend' })).toBeInTheDocument();
  });
});
