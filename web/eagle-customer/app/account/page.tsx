'use client';

/* ── Account Settings ─────────────────────────────────────────────── */

export default function AccountPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-arc-text-1 tracking-tight">Account Settings</h1>
        <p className="text-sm text-arc-text-3 mt-1">Manage your profile, billing, and notification preferences.</p>
      </div>

      {/* Profile */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-arc-text-1">Profile</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Full Name</label>
            <input type="text" defaultValue="Jane Director" className="w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#f77f00]/40" />
          </div>
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Email</label>
            <input type="email" defaultValue="jane@museum.org" className="w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#f77f00]/40" />
          </div>
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Phone</label>
            <input type="tel" defaultValue="+1 (312) 555-0142" className="w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#f77f00]/40" />
          </div>
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Company / Organization</label>
            <input type="text" defaultValue="Museum of Contemporary Art" className="w-full px-3 py-2 rounded-lg border border-arc-border-2 bg-arc-bg-2 text-sm text-arc-text-1 focus:outline-none focus:border-[#f77f00]/40" />
          </div>
        </div>
      </div>

      {/* Shipping Addresses */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-arc-text-1">Saved Addresses</h2>
          <button className="text-xs text-[#f77f00] hover:text-[#f99d2a]">+ Add Address</button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {[
            { label: 'Primary', addr: '456 Art District Blvd, Suite 200\nChicago, IL 60654' },
            { label: 'Warehouse', addr: '789 Storage Way\nChicago, IL 60616' },
          ].map((a) => (
            <div key={a.label} className="rounded-lg border border-arc-border-1 p-3">
              <div className="text-xs font-medium text-arc-text-2 mb-1">{a.label}</div>
              <div className="text-xs text-arc-text-3 whitespace-pre-line">{a.addr}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Billing / Payment */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 space-y-4">
        <h2 className="text-sm font-semibold text-arc-text-1">Billing & Payment</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Payment Method</label>
            <div className="px-3 py-2 rounded-lg border border-arc-border-1 bg-arc-bg-2 text-sm text-arc-text-2">
              Purchase Order — Net 30
            </div>
          </div>
          <div>
            <label className="block text-xs text-arc-text-3 mb-1">Tax Exempt</label>
            <div className="px-3 py-2 rounded-lg border border-arc-border-1 bg-arc-bg-2 text-sm text-arc-text-2">
              Yes — Certificate on file
            </div>
          </div>
        </div>
        <div>
          <label className="block text-xs text-arc-text-3 mb-1">Billing Address</label>
          <div className="px-3 py-2 rounded-lg border border-arc-border-1 bg-arc-bg-2 text-sm text-arc-text-2">
            Same as primary shipping address
          </div>
        </div>
      </div>

      {/* Notifications */}
      <div className="rounded-xl border border-arc-border-1 bg-arc-bg-2 p-5 space-y-3">
        <h2 className="text-sm font-semibold text-arc-text-1">Notifications</h2>
        {[
          { label: 'Order Status Updates', desc: 'Email when order status changes', enabled: true },
          { label: 'Proof Ready', desc: 'Email when a proof is ready for approval', enabled: true },
          { label: 'Quote Activity', desc: 'Email for quote responses and updates', enabled: true },
          { label: 'Invoice Reminders', desc: 'Reminder before invoice due date', enabled: false },
          { label: 'Marketing / Newsletter', desc: 'Product updates and promotions', enabled: false },
        ].map((n) => (
          <div key={n.label} className="flex items-center justify-between py-1">
            <div>
              <div className="text-sm text-arc-text-2">{n.label}</div>
              <div className="text-xs text-arc-text-3">{n.desc}</div>
            </div>
            <div className={`w-9 h-5 rounded-full relative cursor-pointer transition-colors ${n.enabled ? 'bg-[#f77f00]' : 'bg-arc-bg-3'}`}>
              <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${n.enabled ? 'left-4' : 'left-0.5'}`} />
            </div>
          </div>
        ))}
      </div>

      {/* Save */}
      <div className="flex justify-end">
        <button className="px-6 py-2.5 rounded-lg bg-[#f77f00] hover:bg-[#f99d2a] text-black text-sm font-medium transition-colors">
          Save Changes
        </button>
      </div>
    </div>
  );
}
