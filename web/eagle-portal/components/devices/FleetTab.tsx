'use client';

import { useState } from 'react';
import type { EagleEfosSiteTopology, EagleEfosSitePrinter, EagleEfosDispatchQueue } from '@arc/shared/lib/types';
import { api } from '@arc/shared/lib/api-client';
import {
  TH, TD, rowCls, StatusBadge, EmptyRow, TablePanel,
  InlineFormPanel, FormField, inputCls, btnPrimary,
} from './shared';

interface FleetTabProps {
  topology: EagleEfosSiteTopology | null;
  onTopologyChange: () => void;
  onError: (msg: string) => void;
}

export default function FleetTab({ topology, onTopologyChange, onError }: FleetTabProps) {
  const printers = topology?.printers ?? [];
  const queues = topology?.dispatch_queues ?? [];
  const enabledCount = printers.filter((p) => p.enabled).length;
  const activeQueues = queues.filter((q) => q.state === 'active').length;
  const quarantined = queues.filter((q) => q.state === 'quarantined').length;

  // Register Printer form
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    printer_id: '',
    lane: 'AQ',
    printer_class: 'AQ44',
    manufacturer: 'epson',
    adapter: 'cups',
    host: '',
    media_source: 'roll_front',
    calibration_max_age_hours: 72,
  });

  // Printer class options filtered by lane
  const printerClassOptions = form.lane === 'AQ'
    ? [
        { value: 'AQ24', label: 'AQ24 — 24"' },
        { value: 'AQ44', label: 'AQ44 — 44"' },
        { value: 'AQ60', label: 'AQ60 — 60"' },
        { value: 'AQ64', label: 'AQ64 — 64"' },
      ]
    : [
        { value: 'SOL64', label: 'SOL64 — 64"' },
      ];

  const handleSubmit = async () => {
    if (!form.printer_id.trim()) return;
    setSubmitting(true);
    try {
      // Merge new printer into topology via upsert
      const newPrinter = {
        printer_id: form.printer_id.trim(),
        lane: form.lane,
        printer_class: form.printer_class,
        manufacturer: form.manufacturer,
        adapter: form.adapter,
        host: form.host || null,
        media_source: form.media_source,
        calibration_max_age_hours: form.calibration_max_age_hours,
        enabled: true,
      };
      const existingPrinters = topology?.printers ?? [];
      await api.adminEagle.upsertSiteTopology({
        site_id: topology?.site?.site_id,
        printers: [...existingPrinters, newPrinter],
        dispatch_queues: topology?.dispatch_queues ?? [],
      });
      setForm({ printer_id: '', lane: 'AQ', printer_class: 'AQ44', manufacturer: 'epson', adapter: 'cups', host: '', media_source: 'roll_front', calibration_max_age_hours: 72 });
      setShowForm(false);
      onTopologyChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to register printer');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      <InlineFormPanel title="Register Printer" open={showForm} onToggle={() => setShowForm(!showForm)}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <FormField label="Printer ID">
            <input className={inputCls} value={form.printer_id} onChange={(e) => setForm({ ...form, printer_id: e.target.value })} placeholder="P_AQ64_02" />
          </FormField>
          <FormField label="Manufacturer">
            <select className={inputCls} value={form.manufacturer} onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}>
              <option value="epson">Epson</option>
              <option value="canon">Canon</option>
            </select>
          </FormField>
          <FormField label="Lane">
            <select className={inputCls} value={form.lane} onChange={(e) => {
              const lane = e.target.value;
              const defaultClass = lane === 'AQ' ? 'AQ44' : 'SOL64';
              setForm({ ...form, lane, printer_class: defaultClass });
            }}>
              <option value="AQ">AQ — Aqueous</option>
              <option value="SOL">SOL — Solvent</option>
            </select>
          </FormField>
          <FormField label="Printer Class">
            <select className={inputCls} value={form.printer_class} onChange={(e) => setForm({ ...form, printer_class: e.target.value })}>
              {printerClassOptions.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Adapter">
            <select className={inputCls} value={form.adapter} onChange={(e) => setForm({ ...form, adapter: e.target.value })}>
              <option value="cups">CUPS</option>
              <option value="snmp">SNMP</option>
              <option value="direct">Direct</option>
            </select>
          </FormField>
          <FormField label="Host">
            <input className={inputCls} value={form.host} onChange={(e) => setForm({ ...form, host: e.target.value })} placeholder="192.168.1.100" />
          </FormField>
          <FormField label="Media Source">
            <select className={inputCls} value={form.media_source} onChange={(e) => setForm({ ...form, media_source: e.target.value })}>
              <option value="roll_front">Roll Front</option>
              <option value="roll_rear">Roll Rear</option>
              <option value="sheet">Sheet</option>
            </select>
          </FormField>
        </div>
        <div className="flex justify-end pt-2">
          <button onClick={handleSubmit} disabled={submitting || !form.printer_id.trim()} className={btnPrimary}>
            {submitting ? 'Registering\u2026' : 'Register Printer'}
          </button>
        </div>
      </InlineFormPanel>

      {/* Printers table */}
      <TablePanel
        title="Printers"
        count={printers.length}
        rightContent={<span className="text-xs text-arc-text-3">{enabledCount} enabled / {printers.length - enabledCount} disabled</span>}
      >
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-arc-border-1">
              {['Printer ID', 'Mfr', 'Lane', 'Class', 'Adapter', 'Host', 'Media Source', 'Cal Max (h)', 'Status'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {printers.length === 0 ? <EmptyRow colSpan={9} message="No printers configured for this site." /> : printers.map((p, i) => (
              <tr key={p.printer_id} className={rowCls(i)}>
                <td className={`${TD} text-arc-text-1 font-mono text-xs`}>{p.printer_id}</td>
                <td className={`${TD} text-arc-text-2 text-xs capitalize`}>{(p as any).manufacturer ?? 'epson'}</td>
                <td className={`${TD} text-arc-text-2`}>
                  <span className={`inline-block w-2 h-2 rounded-full mr-1.5 ${p.lane === 'AQ' ? 'bg-arc-info' : 'bg-arc-warning'}`} />
                  {p.lane}
                </td>
                <td className={`${TD} text-arc-text-2`}>{p.printer_class}</td>
                <td className={`${TD} text-arc-text-2 text-xs`}>{p.adapter}</td>
                <td className={`${TD} text-arc-text-2 font-mono text-xs`}>{p.host ?? '\u2014'}</td>
                <td className={`${TD} text-arc-text-2 text-xs`}>{p.media_source.replace('_', ' ')}</td>
                <td className={`${TD} text-arc-text-2 tabular-nums`}>{p.calibration_max_age_hours}h</td>
                <td className={TD}><StatusBadge status={p.enabled ? 'active' : 'paused'} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablePanel>

      {/* Dispatch Queues table */}
      <TablePanel
        title="Dispatch Queues"
        count={queues.length}
        rightContent={
          <div className="flex gap-3 text-xs text-arc-text-3">
            <span className="text-arc-success">{activeQueues} active</span>
            {quarantined > 0 && <span className="text-arc-danger">{quarantined} quarantined</span>}
          </div>
        }
      >
        <table className="min-w-full">
          <thead>
            <tr className="border-b border-arc-border-1">
              {['Queue ID', 'Printer', 'Lane', 'Class', 'State', 'Queue Path'].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {queues.length === 0 ? <EmptyRow colSpan={6} message="No dispatch queues configured." /> : queues.map((q, i) => (
              <tr key={q.dispatch_queue_id} className={rowCls(i)}>
                <td className={`${TD} text-arc-text-1 font-mono text-xs`}>{q.dispatch_queue_id}</td>
                <td className={`${TD} text-arc-text-2`}>{q.printer_id}</td>
                <td className={`${TD} text-arc-text-2`}>{q.lane}</td>
                <td className={`${TD} text-arc-text-2`}>{q.printer_class}</td>
                <td className={TD}><StatusBadge status={q.state} /></td>
                <td className={`${TD} text-arc-text-2 font-mono text-xs`}>{q.queue_path ?? '\u2014'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TablePanel>
    </div>
  );
}
