import { useEffect, useRef, useState } from 'react';

/**
 * The live 3D object of the home page. A picture of it shows until the 3D library has loaded,
 * and stays when the browser can't show 3D.
 */
const StudioScene = ({ model, finish, onReady }) => {
  const holderRef = useRef(null);
  const stageRef = useRef(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const [isReady, setIsReady] = useState(false);
  const startRef = useRef({ model, finish });

  useEffect(() => {
    let isCancelled = false;
    import('../studio/studioStage')
      .then(({ createStudioStage }) => {
        if (isCancelled) return;
        stageRef.current = createStudioStage(holderRef.current, startRef.current);
        setIsReady(true);
        onReadyRef.current?.();
      })
      .catch((error) => console.warn('The 3D object could not be shown:', error.message));

    return () => {
      isCancelled = true;
      stageRef.current?.dispose();
      stageRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (model === startRef.current.model) return;
    startRef.current.model = model;
    stageRef.current?.setModel(model);
  }, [model]);

  useEffect(() => {
    startRef.current.finish = finish;
    stageRef.current?.setFinish(finish);
  }, [finish]);

  return (
    <div className="absolute inset-0 overflow-hidden" style={{ containerType: 'size' }}>
      <img
        src="/studio/hero-orange.webp"
        alt={isReady ? '' : 'A DNA model'}
        className={`absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 transition-opacity duration-500 ${isReady ? 'opacity-0' : ''}`}
        style={{ height: 'calc(min(100cqh, 100cqw) / 1.1)' }}
      />
      <div ref={holderRef} className={`absolute inset-0 transition-opacity duration-500 ${isReady ? '' : 'opacity-0'}`} />
    </div>
  );
};

export default StudioScene;
