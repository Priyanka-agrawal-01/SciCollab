import ToolCard from './ToolCard';
import { SliderField } from './ToolFields';

const LIGHTS = [['ambient', 'All around'], ['directional', 'From the side'], ['point', 'From above']];

const LightPanel = ({ lighting, onChange, onClose }) => (
  <ToolCard title="Light" onClose={onClose}>
    <p className="mb-3 text-sm text-muted">Only changes what you see.</p>
    <div className="space-y-3">
      {LIGHTS.map(([key, label]) => (
        <SliderField
          key={key}
          label={label}
          value={lighting[key]}
          max={2}
          step={0.1}
          digits={1}
          onChange={(value) => onChange({ ...lighting, [key]: value })}
        />
      ))}
    </div>
  </ToolCard>
);

export default LightPanel;
