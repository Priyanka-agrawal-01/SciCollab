import { RotateCcw } from 'lucide-react';
import ToolCard from './ToolCard';
import { ColorField, SliderField } from './ToolFields';

const SLIDERS = [['opacity', 'Opacity'], ['metalness', 'Metalness'], ['roughness', 'Roughness']];

/**
 * Colour and surface of the model, or of the selected shape
 */
const MaterialPanel = ({ target, material, onChange, onReset, isLocked, lockReason, onClose }) => {
  const change = (property, value) => onChange({ ...material, [property]: value }, property);

  return (
    <ToolCard title={`Material: ${target}`} onClose={onClose}>
      <p className="mb-3 text-sm text-muted">{isLocked ? lockReason : 'Select a shape to change that instead.'}</p>
      <fieldset disabled={isLocked} className="min-w-0 space-y-3 disabled:opacity-60">
        <ColorField label="Colour" value={material.color} onChange={(value) => change('color', value)} />
        {SLIDERS.map(([property, label]) => (
          <SliderField key={property} label={label} value={material[property]} onChange={(value) => change(property, value)} />
        ))}
        <button onClick={onReset} className="btn w-full bg-field text-sm enabled:hover:bg-line">
          <RotateCcw className="h-4 w-4" />
          Reset material
        </button>
      </fieldset>
    </ToolCard>
  );
};

export default MaterialPanel;
