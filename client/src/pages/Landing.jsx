import { useState } from 'react';
import { Link } from 'react-router-dom';
import AppPreview from '../components/AppPreview';
import Avatar from '../components/Avatar';
import Logo from '../components/Logo';
import StudioScene from '../components/StudioScene';
import { MAX_UPLOAD_MB } from '../utils/scene';

const MODELS = [
  { id: 'dna', label: 'DNA' },
  { id: 'molecule', label: 'Molecule' },
  { id: 'gears', label: 'Gear set' }
];

// Same names and colours as FINISHES in studioModels.js, which would load the 3D library here
const FINISHES = [
  { id: 'orange', label: 'Orange', color: '#ff4a12' },
  { id: 'green', label: 'Green', color: '#08794a' },
  { id: 'blue', label: 'Blue', color: '#1f6feb' },
  { id: 'black', label: 'Black', color: '#202327' }
];

const FEATURES = [
  {
    picture: 'measure',
    title: 'Measure',
    text: 'Click two points for a distance, or three for an angle.',
    overlay: (
      <>
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full" stroke="#fff" strokeWidth="0.8">
          <path d="M9.2 49.7 24.1 48.1" stroke="#1f6feb" strokeWidth="1.2" />
          <circle cx="9.2" cy="49.7" r="2.2" fill="#1f6feb" />
          <circle cx="24.1" cy="48.1" r="2.2" fill="#1f6feb" />
        </svg>
        <span className="absolute left-[3%] top-[58%] rounded-lg bg-ink px-2 py-1 font-mono text-xs text-white">1.236 units</span>
      </>
    )
  },
  {
    picture: 'mark',
    title: 'Mark it up',
    text: 'Pin a comment to the exact spot, draw on the surface or add shapes.',
    overlay: (
      <>
        <span className="absolute left-[52%] top-[56%] -ml-2 -mt-2 h-4 w-4 rounded-full bg-accent ring-[3px] ring-white" />
        <span className="absolute left-[56%] top-[60%] rounded-xl bg-white px-3 py-2 text-sm font-medium shadow-float">One base pair</span>
      </>
    )
  },
  {
    picture: 'people',
    title: 'Bring people in',
    text: 'Send one link. You decide who can move things and who can look and comment.',
    overlay: (
      <span className="absolute bottom-4 left-4 flex -space-x-1.5 rounded-full bg-white p-1.5 shadow-float">
        <Avatar name="Maya" color="#1f6feb" className="h-10 w-10 text-sm ring-2 ring-white" />
        <Avatar name="Arjun" color="#08794a" className="h-10 w-10 text-sm ring-2 ring-white" />
        <Avatar name="You" color="#111316" className="h-10 w-10 text-sm ring-2 ring-white" />
      </span>
    )
  }
];

const Actions = ({ className = '' }) => (
  <div className={`flex flex-wrap gap-3 ${className}`}>
    <Link to="/register" className="btn btn-primary min-h-[52px] px-6">Create a free account</Link>
    <Link to="/demo" className="btn btn-secondary min-h-[52px] px-6">Try the demo</Link>
  </div>
);

const Landing = () => {
  const [model, setModel] = useState('dna');
  const [finish, setFinish] = useState('orange');
  const [isLive, setIsLive] = useState(false); // the 3D object has loaded and can be changed

  return (
    <div className="overflow-x-clip">
      <section className="relative bg-stage lg:min-h-[max(640px,100svh)]">
        <header className="relative z-20 flex items-center justify-between gap-3 px-5 py-4 sm:px-8 lg:px-[5vw]">
          <Logo />
          <nav className="flex items-center gap-1 sm:gap-2">
            <Link to="/demo" className="hidden min-h-[44px] items-center rounded-xl px-3 font-medium hover:bg-white/60 sm:inline-flex">Demo</Link>
            <Link to="/login" className="inline-flex min-h-[44px] items-center rounded-xl px-3 font-medium hover:bg-white/60">Sign in</Link>
            <Link to="/register" className="btn btn-primary hidden sm:inline-flex">Create account</Link>
          </nav>
        </header>

        <div className="pointer-events-none relative z-10 max-w-[760px] px-5 pt-8 sm:px-8 lg:px-[5vw] lg:pb-32 lg:pt-[8vh]">
          <h1 className="text-[clamp(42px,6vw,86px)] leading-[0.98]">Work on 3D models together, live</h1>
          <p className="mb-8 mt-6 max-w-[440px] text-lg text-[#3a4047] sm:text-xl">
            Open a molecule, a scan or a printed part in the browser and send one link.
            Everyone can turn it, measure it and mark it up.
          </p>
          <Actions className="pointer-events-auto" />
        </div>

        <div className="relative h-[420px] lg:absolute lg:bottom-6 lg:left-[38%] lg:right-0 lg:top-10 lg:h-auto">
          <StudioScene model={model} finish={finish} onReady={() => setIsLive(true)} />
        </div>

        {isLive && (
          <div className="relative z-20 flex justify-center px-4 pb-6 lg:absolute lg:bottom-6 lg:right-[5vw] lg:p-0">
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 rounded-2xl bg-white p-1.5 shadow-float">
              <div role="group" aria-label="3D model" className="flex">
                {MODELS.map(({ id, label }) => (
                  <button
                    key={id}
                    onClick={() => setModel(id)}
                    aria-pressed={model === id}
                    className={`min-h-[44px] rounded-xl px-3.5 text-sm font-medium transition-colors ${model === id ? 'bg-ink text-white' : 'hover:bg-field'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div role="group" aria-label="Colour" className="flex">
                {FINISHES.map(({ id, label, color }) => (
                  <button
                    key={id}
                    onClick={() => setFinish(id)}
                    aria-pressed={finish === id}
                    aria-label={label}
                    title={label}
                    className="flex h-11 w-11 items-center justify-center rounded-xl"
                  >
                    <span
                      className={`h-7 w-7 rounded-full ring-offset-2 ${finish === id ? 'ring-2 ring-ink' : ''}`}
                      style={{ backgroundColor: color }}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>

      <section className="bg-white px-4 py-16 sm:px-8 sm:py-24 lg:px-[5vw]">
        <h2 className="mx-auto mb-10 max-w-[15em] text-center text-[clamp(30px,4vw,54px)] leading-[1.05] sm:mb-12">
          The model stays in the middle. Your team works around it.
        </h2>
        <AppPreview finish={finish} />
      </section>

      <section className="bg-white pb-20 sm:pb-28">
        <div className="mx-auto grid max-w-[1240px] gap-10 px-4 sm:px-8 md:grid-cols-3 md:gap-6 lg:gap-8">
          {FEATURES.map(({ picture, title, text, overlay }) => (
            <article key={picture}>
              <div className="relative overflow-hidden rounded-panel bg-gradient-to-b from-field to-[#d3d7dd]" aria-hidden="true">
                <img
                  src={`/studio/${picture}-${finish}.webp`}
                  alt=""
                  width="800"
                  height="800"
                  loading="lazy"
                  className="aspect-square w-full"
                />
                {overlay}
              </div>
              <h3 className="mb-1.5 mt-5 text-2xl">{title}</h3>
              <p className="text-muted">{text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="px-4 py-20 text-center sm:py-28">
        <h2 className="text-[clamp(34px,5vw,64px)] leading-[1.02]">Open your first model</h2>
        <p className="mb-8 mt-4 text-lg text-muted">GLB, GLTF, OBJ, PLY and STL files, up to {MAX_UPLOAD_MB} MB.</p>
        <Actions className="justify-center" />
      </section>

      <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#cdd1d7] px-5 py-6 text-sm text-muted sm:px-8 lg:px-[5vw]">
        <span className="text-ink"><Logo /></span>
        <p>© {new Date().getFullYear()} SciCollab</p>
      </footer>
    </div>
  );
};

export default Landing;
