import { useState, useEffect, useRef } from 'react';
import { Box, Circle, Cylinder, Triangle, Square, Hexagon } from 'lucide-react';
import toast from 'react-hot-toast';

const ShapeCreator = ({ onCreateShape, disabled = false }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedColor, setSelectedColor] = useState('#3b82f6');
  const containerRef = useRef(null);

  // Close the menu when clicking anywhere outside it
  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [isOpen]);

  const shapes = [
    { id: 'box', name: 'Cube', icon: Box, params: { width: 1, height: 1, depth: 1 } },
    { id: 'sphere', name: 'Sphere', icon: Circle, params: { radius: 0.5, widthSegments: 32, heightSegments: 32 } },
    { id: 'cylinder', name: 'Cylinder', icon: Cylinder, params: { radiusTop: 0.5, radiusBottom: 0.5, height: 1, radialSegments: 32 } },
    { id: 'cone', name: 'Cone', icon: Triangle, params: { radius: 0.5, height: 1, radialSegments: 32 } },
    { id: 'torus', name: 'Torus', icon: Hexagon, params: { radius: 0.5, tube: 0.2, radialSegments: 16, tubularSegments: 100 } },
    { id: 'plane', name: 'Plane', icon: Square, params: { width: 2, height: 2 } },
  ];

  const handleCreateShape = (shape) => {
    // Position, size and material are set by the session so the shape lands next to the model
    const shapeData = {
      type: shape.id,
      name: shape.name,
      params: shape.params,
      color: selectedColor
    };

    onCreateShape(shapeData);
    toast.success(`${shape.name} created!`);
    setIsOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        onClick={() => setIsOpen(!isOpen)}
        disabled={disabled}
        aria-expanded={isOpen}
        title={disabled ? 'View-only: ask the session owner for editor access to add shapes' : undefined}
        className={`px-4 py-2.5 bg-gradient-to-r from-cosmic-600 to-cosmic-500 text-white rounded-lg hover:from-cosmic-700 hover:to-cosmic-600 transition-all duration-200 flex items-center justify-center space-x-2 shadow-lg shadow-cosmic-600/30 font-medium disabled:opacity-50 disabled:cursor-not-allowed ${
          isOpen ? 'ring-2 ring-cosmic-400/60' : ''
        }`}
      >
        <Box className="w-5 h-5" />
        <span className="text-sm">Add Shape</span>
      </button>

      {isOpen && !disabled && (
        <div className="absolute top-full left-0 mt-2 w-72 max-h-[70vh] overflow-y-auto bg-dark-surface-primary/95 backdrop-blur-xl rounded-xl shadow-2xl border border-dark-border-default z-50">
          <div className="bg-dark-surface-secondary/80 px-4 py-3 border-b border-dark-border-subtle">
            <h3 className="text-sm font-semibold text-dark-text-primary tracking-wide">CREATE 3D SHAPE</h3>
          </div>
          
          <div className="p-4 space-y-4">
            <div>
              <label className="text-xs font-medium text-dark-text-tertiary block mb-2">
                Shape Color
              </label>
              <div className="flex items-center space-x-2">
                <input
                  type="color"
                  value={selectedColor}
                  onChange={(e) => setSelectedColor(e.target.value)}
                  className="w-12 h-12 rounded-lg cursor-pointer border-2 border-dark-border-default"
                />
                <span className="text-sm font-mono text-dark-text-secondary">{selectedColor}</span>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-dark-text-tertiary block mb-2">
                Select Shape
              </label>
              <div className="grid grid-cols-2 gap-2">
                {shapes.map((shape) => {
                  const Icon = shape.icon;
                  return (
                    <button
                      key={shape.id}
                      onClick={() => handleCreateShape(shape)}
                      className="p-3 border border-dark-border-default rounded-lg hover:border-cosmic-500 hover:bg-dark-surface-tertiary transition-all flex flex-col items-center space-y-2 group"
                    >
                      <Icon className="w-7 h-7 text-dark-text-secondary group-hover:text-cosmic-400 transition-colors" />
                      <span className="text-xs font-medium text-dark-text-secondary group-hover:text-dark-text-primary transition-colors">
                        {shape.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              onClick={() => setIsOpen(false)}
              className="w-full px-4 py-2.5 text-sm text-dark-text-secondary bg-dark-surface-tertiary rounded-lg hover:bg-dark-surface-tertiary/80 hover:text-white transition-all duration-200 font-medium"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShapeCreator;
