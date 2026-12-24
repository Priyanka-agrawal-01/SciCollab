import { Box, Trash2 } from 'lucide-react';
import ToolCard from './ToolCard';

const LAYERS = [['models', 'Model'], ['shapes', 'Shapes'], ['annotations', 'Annotations'], ['drawings', 'Drawings'], ['grid', 'Grid']];

/**
 * Everything in the scene: select or delete objects, and choose what is visible
 */
const ObjectsPanel = ({ objects, selectedObject, onSelect, onDelete, canEdit, layers, onLayerToggle, onClose }) => (
  <ToolCard title="Objects" onClose={onClose}>
    <ul className="-mx-2">
      {objects.map(({ id, label, kind, color }) => {
        const isSelected = selectedObject === id;
        return (
          <li key={id} className={`flex items-center rounded-xl ${isSelected ? 'bg-field' : ''}`}>
            <button
              onClick={() => onSelect(isSelected ? null : id)}
              aria-pressed={isSelected}
              className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2 text-left text-sm hover:bg-field"
            >
              {kind === 'model'
                ? <Box className="h-5 w-5 shrink-0" />
                : <span className="mx-0.5 h-4 w-4 shrink-0 rounded-full ring-1 ring-black/15" style={{ backgroundColor: color }} />}
              <span className={`truncate ${isSelected ? 'font-medium' : ''}`}>{label}</span>
              {isSelected && <span className="ml-auto text-xs text-muted">Selected</span>}
            </button>
            {kind === 'shape' && canEdit && (
              <button
                onClick={() => onDelete(id)}
                title="Delete shape (Del)"
                aria-label={`Delete ${label}`}
                className="btn-icon text-danger enabled:hover:bg-danger-soft"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </li>
        );
      })}
    </ul>

    <h3 className="mb-1 mt-3 border-t border-line pt-3 text-sm">Show</h3>
    {LAYERS.map(([key, label]) => (
      <label key={key} className="flex min-h-[36px] cursor-pointer items-center justify-between text-sm">
        {label}
        <input
          type="checkbox"
          checked={layers[key] !== false}
          onChange={(e) => onLayerToggle(key, e.target.checked)}
          className="h-5 w-5 cursor-pointer accent-ink"
        />
      </label>
    ))}
  </ToolCard>
);

export default ObjectsPanel;
