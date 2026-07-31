export const metadata = {
  title: 'Not found — Innovation Club Voting',
};

export default function NotFound() {
  return (
    <>
      <div className="bg-glow" aria-hidden="true" />
      <main className="wrap">
        <header className="masthead">
          <img
            className="masthead__logo"
            src="/logo.png"
            alt="Innovation Club, DPS Newtown logo"
            width={56}
            height={56}
          />
          <div className="masthead__text">
            <p className="masthead__eyebrow">Innovation Club — DPS Newtown</p>
            <h1 className="masthead__title">404</h1>
          </div>
        </header>
        <section className="card">
          <p className="state__tag state__tag--warn">Not found</p>
          <h2 className="state__title">Nothing here</h2>
          <p className="state__body">
            This voting portal only has one page. Use the personalised link sent to your school email to
            reach the ballot.
          </p>
        </section>
      </main>
    </>
  );
}
