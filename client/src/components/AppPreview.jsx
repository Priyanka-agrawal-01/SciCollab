import { ArrowLeft, Camera, Layers, MapPin, Move, Palette, Pencil, RotateCw, Ruler, Send, Shapes, UserPlus } from 'lucide-react';
import Avatar from './Avatar';

const PEOPLE = {
  maya: { name: 'Maya', color: '#1f6feb' },
  arjun: { name: 'Arjun', color: '#08794a' },
  you: { name: 'You', color: '#111316' }
};

const TOOLS = [Move, RotateCw, Ruler, MapPin, Pencil, Shapes, Palette, Layers];

const CHAT = [
  ['maya', 'How far apart are the gear centres?'],
  ['arjun', 'I measured 1.5, so the teeth will fit.'],
  ['you', 'Good. Then it can be printed.']
];

// Points on the picture, in percent of its size
const CENTRE = [48.3, 49.5];
const SMALL_GEAR = [34.7, 36.3];
const SCREW_HOLE = [72.2, 26.9];

const at = ([left, top]) => ({ left: `${left}%`, top: `${top}%` });

/**
 * A picture of an open session for the home page. Nothing in it can be used, so it is one image to
 * screen readers.
 */
const AppPreview = ({ finish }) => (
  <div
    role="img"
    aria-label="An open session: a gear set in the middle, a distance measured on it, a comment, and the team's chat beside it"
    className="mx-auto grid max-w-[1160px] select-none overflow-hidden rounded-panel bg-white text-left shadow-window lg:h-[600px] lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[64px_minmax(0,1fr)]"
  >
    <div className="flex h-16 items-center gap-3 border-b border-line px-4 lg:col-span-2">
      <ArrowLeft className="h-5 w-5 shrink-0" />
      <span className="min-w-0 flex-1 truncate font-semibold">Gear set</span>
      <span className="flex -space-x-1.5">
        {Object.values(PEOPLE).map((person) => (
          <Avatar key={person.name} {...person} className="h-9 w-9 text-xs ring-2 ring-white" />
        ))}
      </span>
      <span className="hidden h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-medium ring-1 ring-inset ring-line sm:inline-flex">
        <Camera className="h-4 w-4" /> Snapshot
      </span>
      <span className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-3.5 text-sm font-medium text-white">
        <UserPlus className="h-4 w-4" /> Invite
      </span>
    </div>

    <div className="relative h-[340px] overflow-hidden bg-stage sm:h-[440px] lg:h-auto">
      <div className="absolute left-1/2 top-0 aspect-[4/3] h-full -translate-x-1/2">
        <img src={`/studio/app-${finish}.webp`} alt="" width="1200" height="900" loading="lazy" className="h-full w-full" />
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
          <line
            x1={CENTRE[0]} y1={CENTRE[1]} x2={SMALL_GEAR[0]} y2={SMALL_GEAR[1]}
            stroke="#1f6feb" strokeWidth="3" vectorEffect="non-scaling-stroke"
          />
        </svg>
        {[CENTRE, SMALL_GEAR].map((point) => (
          <span key={point[0]} style={at(point)} className="absolute -ml-[7px] -mt-[7px] h-3.5 w-3.5 rounded-full bg-[#1f6feb] ring-2 ring-white" />
        ))}
        <span style={at([41.5, 42.9])} className="absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-lg bg-ink px-2 py-1 font-mono text-xs text-white">
          1.500 units
        </span>
        <span style={at(SCREW_HOLE)} className="absolute -ml-[8px] -mt-[8px] h-4 w-4 rounded-full bg-accent ring-[3px] ring-white" />
        <span style={at([SCREW_HOLE[0], SCREW_HOLE[1] - 5])} className="absolute hidden -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-xl bg-white px-3 py-2 text-sm shadow-float sm:block">
          <b className="font-semibold">Maya</b> Screw goes here
        </span>
      </div>
      <div className="absolute left-3 top-3 hidden flex-col gap-0.5 rounded-2xl bg-white p-1.5 shadow-float md:flex">
        {TOOLS.map((Icon, i) => (
          <span key={i} className={`flex h-10 w-10 items-center justify-center rounded-[10px] ${Icon === Ruler ? 'bg-ink text-white' : ''}`}>
            <Icon className="h-5 w-5" />
          </span>
        ))}
      </div>
    </div>

    <div className="flex min-w-0 flex-col border-t border-line lg:border-l lg:border-t-0">
      <div className="flex gap-1 p-3 text-sm font-medium text-muted">
        <span className="rounded-lg bg-field px-3 py-1.5 text-ink">Chat</span>
        <span className="px-3 py-1.5">Notes</span>
        <span className="px-3 py-1.5">People</span>
      </div>
      <div className="flex flex-1 flex-col gap-4 px-4 py-2">
        {CHAT.map(([key, text]) => (
          <div key={key} className="flex gap-3">
            <Avatar {...PEOPLE[key]} />
            <p className="min-w-0 text-sm"><b className="block font-semibold">{PEOPLE[key].name}</b>{text}</p>
          </div>
        ))}
      </div>
      <div className="m-3 flex h-12 items-center justify-between rounded-xl bg-field pl-4 pr-1.5 text-sm text-muted">
        Write a message
        <span className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-ink text-white"><Send className="h-4 w-4" /></span>
      </div>
    </div>
  </div>
);

export default AppPreview;
