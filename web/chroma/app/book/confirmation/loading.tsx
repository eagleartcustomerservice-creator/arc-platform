export default function ConfirmationLoading() {
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center space-y-6">
      <div className="animate-spin h-10 w-10 border-2 border-[#00b4d8] border-t-transparent rounded-full mx-auto" />
      <p className="text-sm text-arc-text-2">Loading confirmation...</p>
    </div>
  );
}
