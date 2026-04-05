import { getAllChapters } from '../../lib/chapters';
import Link from 'next/link';

export default function ManualIndex() {
  const chapters = getAllChapters();
  const complete = chapters.filter(c => c.status === 'complete').length;

  return (
    <div>
      <h1 style={{ fontFamily: 'Georgia, serif', borderBottom: '2px solid #111', paddingBottom: 8 }}>
        ARC Platform Manual
      </h1>
      <p style={{ color: '#555', fontSize: 14 }}>
        {complete} of {chapters.length} chapters complete.
      </p>
      <p>
        Select a chapter from the sidebar, or{' '}
        <a href="#" style={{ color: '#2563eb' }}>download a package</a>.
      </p>
      <h2>Writing Order</h2>
      <p style={{ fontSize: 13, color: '#555' }}>
        Part 0 → Part 5 → Part 1 → Part 2 → Part 3 → Part 4 → Part 6 → Part 7
      </p>
    </div>
  );
}
