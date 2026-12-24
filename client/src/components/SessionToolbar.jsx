import { Fragment } from 'react';
import {
  Home, Layers, MapPin, Maximize2, Move, Palette, Pencil, RotateCw, Ruler, Shapes, Sun, TriangleRight
} from 'lucide-react';

// `tool` is used on the model, `panel` opens a card with settings
const GROUPS = [
  [
    { tool: 'translate', label: 'Move', icon: Move, shortcut: 'G' },
    { tool: 'rotate', label: 'Rotate', icon: RotateCw, shortcut: 'R' },
    { tool: 'scale', label: 'Scale', icon: Maximize2, shortcut: 'S' }
  ],
  [
    { tool: 'distance', label: 'Distance', icon: Ruler },
    { tool: 'angle', label: 'Angle', icon: TriangleRight },
    { tool: 'annotate', label: 'Annotate', icon: MapPin, needsConnection: true },
    { tool: 'draw', label: 'Draw', icon: Pencil, needsConnection: true }
  ],
  [
    { panel: 'shapes', label: 'Shapes', icon: Shapes },
    { panel: 'material', label: 'Material', icon: Palette },
    { panel: 'light', label: 'Light', icon: Sun },
    { panel: 'objects', label: 'Objects', icon: Layers }
  ]
];

/**
 * Tools of a session: a column of icons beside the model, or rows with names below it on phones
 */
const SessionToolbar = ({ activeTool, onToolChange, openPanel, onPanelChange, onResetCamera, isLive }) => {
  const renderButton = ({ label, icon: Icon, shortcut, isOn, ...props }) => (
    <button
      key={label}
      aria-keyshortcuts={shortcut}
      className={`group relative flex h-[52px] flex-col items-center justify-center gap-0.5 rounded-[10px] transition-colors disabled:cursor-not-allowed disabled:opacity-35 md:h-10 md:w-10 ${
        isOn ? 'bg-ink text-white' : 'enabled:hover:bg-field'
      }`}
      {...props}
    >
      <Icon className="h-5 w-5" />
      {/* The name shows below the icon on phones, and beside it while pointing at it on wide screens */}
      <span className="whitespace-nowrap text-xs md:pointer-events-none md:absolute md:left-full md:ml-3 md:rounded-lg md:bg-ink md:px-2.5 md:py-1.5 md:text-white md:opacity-0 md:transition-opacity md:group-hover:opacity-100 md:group-focus-visible:opacity-100">
        {label}
        {shortcut && <kbd aria-hidden="true" className="ml-2 hidden font-mono opacity-60 md:inline">{shortcut}</kbd>}
      </span>
    </button>
  );

  return (
    <div
      role="toolbar"
      aria-label="Tools"
      className="z-20 grid shrink-0 grid-cols-6 border-t border-line bg-white p-1.5 md:absolute md:left-3 md:top-3 md:grid-cols-1 md:gap-0.5 md:rounded-2xl md:border-0 md:shadow-float short:md:grid-cols-2"
    >
      {GROUPS.map((group, i) => (
        <Fragment key={i}>
          {i > 0 && <span className="col-span-full mx-1.5 my-1 hidden h-px bg-line md:block"></span>}
          {group.map(({ tool, panel, needsConnection, ...button }) => (tool
            ? renderButton({
                ...button,
                isOn: activeTool === tool,
                'aria-pressed': activeTool === tool,
                disabled: needsConnection && !isLive,
                onClick: () => onToolChange(tool)
              })
            : renderButton({
                ...button,
                isOn: openPanel === panel,
                'aria-expanded': openPanel === panel,
                onClick: () => onPanelChange(openPanel === panel ? null : panel)
              })
          ))}
        </Fragment>
      ))}
      <span className="col-span-full mx-1.5 my-1 hidden h-px bg-line md:block"></span>
      {renderButton({ label: 'Reset', icon: Home, 'aria-label': 'Reset view', onClick: onResetCamera })}
    </div>
  );
};

export default SessionToolbar;
