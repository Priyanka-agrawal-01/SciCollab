import Logo from './Logo';

/**
 * Sign-in and sign-up pages: the form on the left, a model on the right on wide screens
 */
const AuthLayout = ({ title, notice, error, children, footer }) => (
  <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
    <main className="flex flex-col bg-white px-5 py-5 sm:px-10">
      <Logo />
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center py-10">
        <h1 className="mb-6 text-4xl">{title}</h1>

        {notice && !error && (
          <p className="mb-5 rounded-xl bg-field px-4 py-3 text-sm">{notice}</p>
        )}
        {error && (
          <p role="alert" className="mb-5 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>
        )}

        {children}
        <p className="mt-6 text-center text-sm text-muted">{footer}</p>
      </div>
    </main>
    <div className="relative hidden overflow-hidden bg-stage lg:block" aria-hidden="true">
      <img
        src="/studio/hero-orange.webp"
        alt=""
        className="absolute left-1/2 top-1/2 h-[86%] max-w-none -translate-x-1/2 -translate-y-1/2"
      />
    </div>
  </div>
);

export default AuthLayout;
