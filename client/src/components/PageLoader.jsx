const PageLoader = ({ label = 'Loading', className = 'min-h-dvh' }) => (
  <div role="status" className={`flex flex-col items-center justify-center gap-4 text-muted ${className}`}>
    <span className="spinner h-9 w-9 text-ink"></span>
    {label}
  </div>
);

export default PageLoader;
