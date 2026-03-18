/**
 * Studio layout — escapes root <main> padding for full-bleed canvas.
 */
export default function StudioLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="-mx-[var(--arc-page-x)] -my-[var(--arc-section-gap)] lg:-mx-[var(--arc-page-x-lg)]">
      {children}
    </div>
  );
}
