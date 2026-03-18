'use client';

/* ── Shipment Tracking (Lane A) ──────────────────────────────────── */

import Link from 'next/link';

const TRACKING_STEPS = [
  { label: 'Label Created', time: 'Jan 17, 2024 10:00 AM', location: 'Eagle Print Lab, Nashville TN', done: true },
  { label: 'Picked Up', time: 'Jan 17, 2024 3:30 PM', location: 'Nashville, TN', done: true },
  { label: 'In Transit', time: 'Jan 18, 2024 8:15 AM', location: 'Memphis, TN', done: true, active: true },
  { label: 'Out for Delivery', time: '', location: '', done: false },
  { label: 'Delivered', time: '', location: '', done: false },
];

export default function TrackingPage() {
  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/orders" className="text-sm text-arc-text-3 hover:text-arc-text-2">← Orders</Link>
      </div>

      <div>
        <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Track Shipment</h1>
        <p className="text-sm text-arc-text-3 mt-1">Order eord_001 · UPS Ground</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Map placeholder */}
        <div className="lg:col-span-2 rounded-xl border border-arc-border-1 bg-arc-bg-2 aspect-[16/9] flex items-center justify-center">
          <div className="text-center text-arc-text-3">
            <div className="text-4xl mb-3">🗺</div>
            <div className="text-sm">Shipment tracking map</div>
            <div className="text-xs mt-1 text-arc-text-3">
              Nashville, TN → New York, NY
            </div>
          </div>
        </div>

        {/* Tracking timeline */}
        <div className="space-y-4">
          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-1">Tracking Number</h3>
            <div className="text-sm text-[#f77f00] font-mono mb-4">1Z999AA10123456784</div>

            <h3 className="text-sm font-semibold text-arc-text-1 mb-3">Timeline</h3>
            <div className="space-y-0">
              {TRACKING_STEPS.map((step, i) => (
                <div key={i} className="flex gap-3 pb-5 last:pb-0">
                  <div className="flex flex-col items-center">
                    <div className={`w-2.5 h-2.5 rounded-full ${
                      step.active ? 'bg-[#f99d2a]' :
                      step.done ? 'bg-emerald-500' :
                      'bg-arc-bg-3'
                    }`} />
                    {i < TRACKING_STEPS.length - 1 && (
                      <div className={`w-0.5 flex-1 mt-1 ${step.done ? 'bg-emerald-500/40' : 'bg-arc-bg-2'}`} />
                    )}
                  </div>
                  <div>
                    <div className={`text-xs ${step.active ? 'text-[#f77f00] font-medium' : step.done ? 'text-arc-text-2' : 'text-arc-text-3'}`}>
                      {step.label}
                    </div>
                    {step.time && <div className="text-[10px] text-arc-text-3 mt-0.5">{step.time}</div>}
                    {step.location && <div className="text-[10px] text-arc-text-3">{step.location}</div>}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 text-xs space-y-2">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-1">Delivery Estimate</h3>
            <div className="text-arc-text-2">January 22, 2024</div>
            <div className="text-arc-text-3">UPS Ground · Signature required</div>
          </div>

          <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 text-xs space-y-2">
            <h3 className="text-sm font-semibold text-arc-text-1 mb-1">Shipping To</h3>
            <div className="text-arc-text-2">
              John Smith<br />
              123 Gallery Row<br />
              New York, NY 10001
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
