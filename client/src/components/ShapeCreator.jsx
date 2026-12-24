import { useState } from 'react';
import { Box, Circle, Cone, Cylinder, Square, Torus } from 'lucide-react';
import toast from 'react-hot-toast';
import ToolCard from './ToolCard';
import { ColorField } from './ToolFields';

const SHAPES = [
  { id: 'box', name: 'Cube', icon: Box, params: { width: 1, height: 1, depth: 1 } },
  { id: 'sphere', name: 'Sphere', icon: Circle, params: { radius: 0.5, widthSegments: 32, heightSegments: 32 } },
  { id: 'cylinder', name: 'Cylinder', icon: Cylinder, params: { radiusTop: 0.5, radiusBottom: 0.5, height: 1, radialSegments: 32 } },
  { id: 'cone', name: 'Cone', icon: Cone, params: { radius: 0.5, height: 1, radialSegments: 32 } },
  { id: 'torus', name: 'Torus', icon: Torus, params: { radius: 0.5, tube: 0.2, radialSegments: 16, tubularSegments: 100 } },
  { id: 'plane', name: 'Plane', icon: Square, params: { width: 2, height: 2 } }
];

const ShapeCreator = ({ onCreateShape, isLocked = false, lockReason = '', onClose }) => {
  const [color, setColor] = useState('#1f6feb');

  // Position, size and material are set by the session so the shape lands next to the model
  const createShape = ({ id, name, params }) => {
    onCreateShape({ type: id, name, params, color });
    toast.success(`${name} added`);
  };

  return (
    <ToolCard title="Add a shape" onClose={onClose}>
      {isLocked && <p className="mb-3 text-sm text-muted">{lockReason}</p>}
      <fieldset disabled={isLocked} className="min-w-0 disabled:opacity-60">
        <ColorField label="Colour" value={color} onChange={setColor} />
        <div className="mt-3 grid grid-cols-3 gap-2">
          {SHAPES.map((shape) => (
            <button
              key={shape.id}
              onClick={() => createShape(shape)}
              className="flex flex-col items-center gap-1 rounded-xl bg-field py-2 text-xs md:py-3 transition-colors enabled:hover:bg-line disabled:cursor-not-allowed"
            >
              <shape.icon className="h-6 w-6" />
              {shape.name}
            </button>
          ))}
        </div>
      </fieldset>
    </ToolCard>
  );
};

export default ShapeCreator;
