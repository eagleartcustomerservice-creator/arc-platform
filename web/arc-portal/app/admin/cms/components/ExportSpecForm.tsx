'use client';

import { useMemo, useState } from 'react';

export type CmsWorkingSpace = 'AdobeRGB1998' | 'sRGB' | 'ProPhotoRGB';

export type CmsExportSpecV1 = {
  schema: 'cms.export_spec.v1';
  format: 'tiff';
  bit_depth: 16;
  color_space: CmsWorkingSpace;
  embed_icc_profile_sha256: string;
  dpi: { x: number; y: number };
  resample: { enabled: boolean };
  no_stretch: true;
};

export function ExportSpecForm(props: { onSubmit: (spec: CmsExportSpecV1) => void }) {
  const [icc, setIcc] = useState('');
  const [dpi, setDpi] = useState(300);
  const [workingSpace, setWorkingSpace] = useState<CmsWorkingSpace>('AdobeRGB1998');

  const validIcc = useMemo(() => /^[a-fA-F0-9]{64}$/.test(icc.trim()), [icc]);
  const validDpi = Number.isFinite(dpi) && dpi > 0;

  return (
    <div className="rounded-2xl border p-3 space-y-2">
      <div className="text-sm font-semibold">Export Spec (Master)</div>

      <label className="text-sm font-semibold" htmlFor="cms-working-space">
        color_space
      </label>
      <select
        id="cms-working-space"
        className="w-full rounded-xl border p-2 font-mono text-sm"
        value={workingSpace}
        onChange={(e) => setWorkingSpace(e.target.value as CmsWorkingSpace)}
      >
        <option value="AdobeRGB1998">AdobeRGB1998</option>
        <option value="sRGB">sRGB</option>
        <option value="ProPhotoRGB">ProPhotoRGB</option>
      </select>

      <label className="text-sm font-semibold" htmlFor="cms-icc-sha">
        embed_icc_profile_sha256
      </label>
      <input
        id="cms-icc-sha"
        className="w-full rounded-xl border p-2 font-mono text-sm"
        value={icc}
        onChange={(e) => setIcc(e.target.value)}
        placeholder="64-char sha256…"
      />

      <label className="text-sm font-semibold" htmlFor="cms-dpi">
        DPI
      </label>
      <input
        id="cms-dpi"
        type="number"
        min={1}
        className="w-full rounded-xl border p-2 font-mono text-sm"
        value={dpi}
        onChange={(e) => setDpi(Number(e.target.value))}
      />

      <button
        className="rounded-xl border px-3 py-2 text-sm disabled:opacity-50"
        onClick={() =>
          props.onSubmit({
            schema: 'cms.export_spec.v1',
            format: 'tiff',
            bit_depth: 16,
            color_space: workingSpace,
            embed_icc_profile_sha256: icc.trim(),
            dpi: { x: dpi, y: dpi },
            resample: { enabled: false },
            no_stretch: true,
          })
        }
        disabled={!validIcc || !validDpi}
      >
        Use this spec
      </button>
    </div>
  );
}
