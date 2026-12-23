import * as THREE from 'three';
import { REFLECTION_STRENGTH } from '../utils/scene';

// Geometry for each shape type; sizes are unit-ish, the shape's scale sets the final size
const ShapeGeometry = ({ type, params }) => {
  switch (type) {
    case 'box':
      return <boxGeometry args={[params.width, params.height, params.depth]} />;
    case 'sphere':
      return <sphereGeometry args={[params.radius, params.widthSegments, params.heightSegments]} />;
    case 'cylinder':
      return <cylinderGeometry args={[params.radiusTop, params.radiusBottom, params.height, params.radialSegments]} />;
    case 'cone':
      return <coneGeometry args={[params.radius, params.height, params.radialSegments]} />;
    case 'torus':
      return <torusGeometry args={[params.radius, params.tube, params.radialSegments, params.tubularSegments]} />;
    case 'plane':
      return <planeGeometry args={[params.width, params.height]} />;
    default:
      return <boxGeometry args={[1, 1, 1]} />;
  }
};

const Shape3D = ({ shape, onClick }) => {
  const material = shape.material || {};
  const opacity = material.opacity ?? 1;

  return (
    <mesh
      name={shape.id}
      position={shape.position}
      rotation={shape.rotation}
      scale={shape.scale}
      castShadow
      receiveShadow
      onClick={onClick}
    >
      <ShapeGeometry type={shape.type} params={shape.params} />
      <meshStandardMaterial
        envMapIntensity={REFLECTION_STRENGTH}
        color={material.color ?? shape.color}
        opacity={opacity}
        transparent={opacity < 1}
        metalness={material.metalness ?? 0.3}
        roughness={material.roughness ?? 0.5}
        side={shape.type === 'plane' ? THREE.DoubleSide : THREE.FrontSide}
      />
    </mesh>
  );
};

export default Shape3D;
