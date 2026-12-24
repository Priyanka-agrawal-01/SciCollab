import { Link } from 'react-router-dom';
import { MapPin, MessageSquare, Users } from 'lucide-react';
import Logo from '../components/Logo';
import { demoSessions } from '../utils/demoData';

/**
 * Sample sessions anyone can open without an account
 */
const DemoDashboard = () => (
  <div className="min-h-dvh">
    <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
      <Logo />
      <Link to="/register" className="btn btn-primary">Create account</Link>
    </header>

    <main className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6 sm:pt-12">
      <h1 className="text-[clamp(38px,5vw,64px)] leading-none">Try the demo</h1>
      <p className="mb-10 mt-5 max-w-2xl text-lg text-[#3a4047]">
        Open a sample session and use every tool: measure, draw, annotate, add shapes and change materials.
        No account needed. The other people are samples, and nothing you do is saved.
      </p>

      <ul className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {demoSessions.map((session) => (
          <li key={session._id}>
            <Link
              to={`/demo/${session._id}`}
              className="group flex h-full flex-col overflow-hidden rounded-panel bg-white transition-shadow hover:shadow-float"
            >
              <span className="block overflow-hidden bg-gradient-to-b from-field to-[#d3d7dd]">
                <img
                  src={`/studio/${session._id}.webp`}
                  alt=""
                  width="800"
                  height="600"
                  className="aspect-[4/3] w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
              </span>
              <span className="flex flex-1 flex-col p-5">
                <h2 className="text-xl">{session.name}</h2>
                <span className="mb-5 mt-1 text-sm text-muted">{session.summary}</span>
                <span className="mt-auto flex items-center gap-4 text-sm text-muted">
                  <span className="flex items-center gap-1.5" title="People">
                    <Users className="h-4 w-4" />{session.participants.length}
                  </span>
                  <span className="flex items-center gap-1.5" title="Annotations">
                    <MapPin className="h-4 w-4" />{session.annotations.length}
                  </span>
                  <span className="flex items-center gap-1.5" title="Messages">
                    <MessageSquare className="h-4 w-4" />{session.chat.length}
                  </span>
                  <span className="ml-auto font-medium text-ink">Open</span>
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  </div>
);

export default DemoDashboard;
