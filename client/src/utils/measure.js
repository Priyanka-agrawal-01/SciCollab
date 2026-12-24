import { MathUtils, Vector3 } from 'three';

// Group clicked points into distance pairs or angle triples and compute their values
export const groupMeasurements = (mode, points) => {
  const groupSize = mode === 'angle' ? 3 : 2;
  const groups = [];

  for (let i = 0; i < points.length; i += groupSize) {
    const vectors = points.slice(i, i + groupSize).map((p) => new Vector3(...p));
    const group = { vectors, complete: vectors.length === groupSize, label: null, labelPosition: null };

    if (group.complete && mode === 'distance') {
      const distance = vectors[0].distanceTo(vectors[1]);
      group.label = `${distance.toFixed(distance < 10 ? 3 : 2)} units`;
      group.labelPosition = vectors[0].clone().lerp(vectors[1], 0.5);
    } else if (group.complete && mode === 'angle') {
      // Angle at the middle point, between the first and last points
      const a = vectors[0].clone().sub(vectors[1]);
      const b = vectors[2].clone().sub(vectors[1]);
      group.label = `${MathUtils.radToDeg(a.angleTo(b)).toFixed(1)}°`;
      group.labelPosition = vectors[1];
    }

    groups.push(group);
  }

  return groups;
};
