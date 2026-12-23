import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Layers, MessageSquare, Tag, Users } from 'lucide-react';
import CosmicBackground from '../components/CosmicBackground';
import { demoSessions } from '../utils/demoData';

/**
 * Sample sessions anyone can open without an account
 */
const DemoDashboard = () => (
  <div className="min-h-screen cosmic-bg">
    <CosmicBackground />

    <header className="relative z-10 max-w-7xl mx-auto px-4 py-6 flex items-center justify-between gap-4">
      <Link to="/" className="flex items-center gap-3">
        <Layers className="w-8 h-8 text-cosmic-400" />
        <span className="text-xl font-display font-bold gradient-text-animated">SciCollab</span>
      </Link>
      <Link to="/" className="flex items-center gap-2 text-white/80 hover:text-white">
        <ArrowLeft className="w-4 h-4" />
        <span>Back</span>
      </Link>
    </header>

    <main className="relative z-10 max-w-7xl mx-auto px-4 py-8">
      <h1 className="text-3xl sm:text-4xl font-display font-bold text-white mb-3">Try the demo</h1>
      <p className="text-white/80 max-w-2xl mb-8">
        Open a sample session and use every tool: measure, draw, annotate, add shapes and change materials.
        No account needed. The other people are samples, and nothing you do is saved.
      </p>

      <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {demoSessions.map((session) => (
          <li key={session._id}>
            <Link to={`/demo/${session._id}`} className="card h-full flex flex-col group">
              <h2 className="text-xl font-display font-semibold text-white mb-2">{session.name}</h2>
              <p className="text-white/70 mb-6">{session.summary}</p>
              <div className="mt-auto flex items-center justify-between text-sm text-white/70">
                <span className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5" title="People">
                    <Users className="w-4 h-4 text-cosmic-400" />{session.participants.length}
                  </span>
                  <span className="flex items-center gap-1.5" title="Annotations">
                    <Tag className="w-4 h-4 text-cosmic-400" />{session.annotations.length}
                  </span>
                  <span className="flex items-center gap-1.5" title="Messages">
                    <MessageSquare className="w-4 h-4 text-cosmic-400" />{session.chat.length}
                  </span>
                </span>
                <span className="flex items-center gap-1.5 font-medium text-white">
                  Open
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </span>
              </div>
            </Link>
          </li>
        ))}
      </ul>

      <div className="mt-10 flex flex-col sm:flex-row sm:items-center gap-4">
        <Link to="/register" className="btn btn-primary self-start">Create a free account</Link>
        <p className="text-white/70">to upload your own models and work with other people live.</p>
      </div>
    </main>
  </div>
);

export default DemoDashboard;
