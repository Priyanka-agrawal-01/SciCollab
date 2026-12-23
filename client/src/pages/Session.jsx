import { useCallback, useEffect, useState, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { 
  MessageSquare, 
  Users, 
  Tag, 
  Send, 
  Download,
  ArrowLeft,
  AlertCircle,
  FileText,
  Save,
  UserPlus,
  Trash2,
  X,
  PanelLeft,
  PanelRight
} from 'lucide-react';
import Viewer3D from '../components/Viewer3D';
import ViewerControls from '../components/ViewerControls';
import ShapeCreator from '../components/ShapeCreator';
import InviteModal from '../components/InviteModal';
import SessionNotes from '../components/SessionNotes';
import ParticipantsPanel from '../components/ParticipantsPanel';
import useSessionStore from '../store/sessionStore';
import useAuthStore from '../store/authStore';
import { sessionAPI, fileAPI, annotationAPI, getErrorMessage } from '../utils/api';
import { MODEL_ID, DEFAULT_SHAPE_MATERIAL } from '../utils/scene';
import { demoUser, getDemoSession } from '../utils/demoData';
import { DEMO_MODELS } from '../utils/demoModels';
import { 
  initSocket, 
  joinSession, 
  leaveSession,
  sendCameraMove,
  addAnnotation,
  sendChatMessage,
  saveSession,
  addShape,
  updateShape,
  deleteShape,
  updateModel,
  onSocketEvent,
  offSocketEvent
} from '../utils/socket';
import toast from 'react-hot-toast';

// Shown in the material editor until the model reports its own material values
const FALLBACK_MODEL_MATERIAL = { color: '#ffffff', opacity: 1, metalness: 0, roughness: 1 };

// Shape and model edits (drags, sliders) are batched and sent at most this often
const SCENE_SYNC_INTERVAL_MS = 100;

const DEFAULT_MODEL_TRANSFORM = { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] };

// Saved model state -> { transform, material overrides } with defaults for older sessions
const readModelState = (modelState) => {
  const vec3 = (value, fallback) => (Array.isArray(value) && value.length === 3 ? value : fallback);
  return {
    transform: {
      position: vec3(modelState?.position, DEFAULT_MODEL_TRANSFORM.position),
      rotation: vec3(modelState?.rotation, DEFAULT_MODEL_TRANSFORM.rotation),
      scale: vec3(modelState?.scale, DEFAULT_MODEL_TRANSFORM.scale)
    },
    material: Object.fromEntries(
      Object.entries(modelState?.material || {}).filter(([, value]) => value !== undefined && value !== null)
    )
  };
};

const SIDEBAR_TABS = [
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'annotations', label: 'Annotations', icon: Tag },
  { id: 'notes', label: 'Notes', icon: FileText },
  { id: 'people', label: 'People', icon: Users }
];

const MAX_CHAT_LENGTH = 2000;
const MAX_ANNOTATION_LENGTH = 1000;

// The view saved with "Save", or null when nobody saved one (sessions are created with this default)
const readSavedCamera = (cameraState) => {
  const { position, target } = cameraState || {};
  if (!position || !target) return null;
  const isDefault = position.x === 0 && position.y === 0 && position.z === 5
    && target.x === 0 && target.y === 0 && target.z === 0;
  return isDefault ? null : { position, target };
};

// Saved strokes as [x, y, z] points; older 2D screen-space strokes have no z and are skipped
const toStrokes = (drawings = []) => drawings
  .filter(d => d.path?.length > 1 && d.path.every(p => typeof p.z === 'number'))
  .map(d => ({ id: d.id || d._id, color: d.color, points: d.path.map(p => [p.x, p.y, p.z]) }));

// Id of a ref that may or may not be populated by the API
const refId = (ref) => (ref && ref._id ? ref._id : ref);

// Merge a partial shape update ({ position, material, ... }) into a shape
const mergeShapeChanges = (shape, changes) => ({
  ...shape,
  ...changes,
  material: changes.material ? { ...shape.material, ...changes.material } : shape.material
});

/**
 * `demo` shows one of the sample sessions: everything happens in this browser and nothing is saved
 */
const Session = ({ demo = false }) => {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { user: signedInUser, token } = useAuthStore();
  const user = demo ? demoUser : signedInUser;
  const {
    currentSession,
    annotations,
    chatMessages,
    activeUsers,
    isConnected: isLive, // the server has us in the session, so changes are saved and shared
    setCurrentSession,
    updateCurrentSession,
    setAnnotations,
    addAnnotation: addAnnotationToStore,
    updateAnnotation: updateAnnotationInStore,
    removeAnnotation,
    setConnected,
    addChatMessage,
    setActiveUsers,
    addActiveUser,
    removeActiveUser,
    resetSession
  } = useSessionStore();

  const [fileUrl, setFileUrl] = useState('');
  const [fileType, setFileType] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [showOffline, setShowOffline] = useState(false);
  const [sidebarTab, setSidebarTab] = useState('chat');
  const [chatInput, setChatInput] = useState('');
  const [annotationMode, setAnnotationMode] = useState(false);
  const [annotationText, setAnnotationText] = useState('');
  const [annotationColor, setAnnotationColor] = useState('#ff0000');
  const [pendingAnnotationCoords, setPendingAnnotationCoords] = useState(null);
  const [externalCamera, setExternalCamera] = useState(null);
  const [shareView, setShareView] = useState(true); // move together with the others' cameras
  const shareViewRef = useRef(shareView);
  shareViewRef.current = shareView;
  const [showInviteModal, setShowInviteModal] = useState(false);
  // Side panels start hidden on narrow windows so the 3D view keeps usable space
  const [showControls, setShowControls] = useState(() => window.innerWidth >= 768);
  const [showSidebar, setShowSidebar] = useState(() => window.innerWidth >= 1024);
  
  // Viewer controls state
  const [transformMode, setTransformMode] = useState(null);
  const [measurementMode, setMeasurementMode] = useState(null);
  const [layers, setLayers] = useState({ models: true, shapes: true, annotations: true, drawings: true, grid: true });
  const [shapes, setShapes] = useState([]);
  const [selectedObject, setSelectedObject] = useState(null); // MODEL_ID, a shape id, or null
  const [modelInfo, setModelInfo] = useState(null); // { bounds, material } reported by the viewer
  const [modelMaterial, setModelMaterial] = useState({}); // material overrides applied to the model
  const [modelTransform, setModelTransform] = useState(DEFAULT_MODEL_TRANSFORM);
  const [savedDrawings, setSavedDrawings] = useState([]);
  const pendingSceneUpdates = useRef({}); // MODEL_ID or shapeId -> { changes, timer } waiting to be sent
  const [lighting, setLighting] = useState({
    ambient: 0.5,
    directional: 1,
    point: 0.5
  });
  
  const chatEndRef = useRef(null);
  const viewerRef = useRef(null);

  useEffect(() => {
    if (demo) {
      loadDemo();
      return resetSession;
    }

    loadSession();
    if (!initSocket(token)) return resetSession;

    const listeners = {
      sessionJoined: handleSessionJoined,
      disconnect: () => setConnected(false),
      sessionSaved: () => toast.success('View saved. The session will open like this.'),
      sessionDeleted: handleSessionDeleted,
      annotationCreated: handleAnnotationCreated,
      annotationUpdated: ({ annotation }) => updateAnnotationInStore(annotation._id, annotation),
      annotationDeleted: ({ annotationId }) => removeAnnotation(annotationId),
      cameraMove: handleCameraMove,
      chatMessage: addChatMessage,
      userJoined: handleUserJoined,
      userLeft: ({ userId }) => removeActiveUser(userId),
      error: handleSocketError,
      shapeAdded: handleShapeAdded,
      shapeUpdated: handleShapeUpdated,
      shapeDeleted: handleShapeDeleted,
      shapesSync: handleShapesSync,
      modelUpdated: handleModelUpdated,
      modelSync: handleModelSync
    };
    Object.entries(listeners).forEach(([event, listener]) => onSocketEvent(event, listener));
    joinSession(sessionId);

    return () => {
      // Send any batched shape/model edits before leaving
      flushSceneUpdates();
      leaveSession(sessionId);
      Object.entries(listeners).forEach(([event, listener]) => offSocketEvent(event, listener));
      resetSession();
    };
    // The handlers only use state setters and refs, so the ones from the first render stay correct
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, token, demo]);

  // Tell people when the connection is gone, but not during the short moment of connecting
  useEffect(() => {
    if (isLive) {
      setShowOffline(false);
      return;
    }
    const timer = setTimeout(() => setShowOffline(true), 3000);
    return () => clearTimeout(timer);
  }, [isLive]);

  // Show/hide the side panels when the window crosses a size breakpoint (manual toggles work in between)
  useEffect(() => {
    const controlsQuery = window.matchMedia('(min-width: 768px)');
    const sidebarQuery = window.matchMedia('(min-width: 1024px)');
    const syncControls = (e) => setShowControls(e.matches);
    const syncSidebar = (e) => setShowSidebar(e.matches);
    controlsQuery.addEventListener('change', syncControls);
    sidebarQuery.addEventListener('change', syncSidebar);
    return () => {
      controlsQuery.removeEventListener('change', syncControls);
      sidebarQuery.removeEventListener('change', syncSidebar);
    };
  }, []);

  // Keyboard shortcuts for viewer tools; re-registered each render so handlers see current state
  useEffect(() => {
    const handleKeyDown = (e) => {
      // Don't trigger while typing, or on browser shortcuts like Ctrl+S / Ctrl+R
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.key.toLowerCase()) {
        case 'g':
          handleTransformModeChange('translate');
          break;
        case 'r':
          handleTransformModeChange('rotate');
          break;
        case 's':
          handleTransformModeChange('scale');
          break;
        case 'delete':
        case 'backspace':
          if (canEditScene && selectedObject && selectedObject !== MODEL_ID) handleDeleteShape(selectedObject);
          break;
        case 'escape':
          setTransformMode(null);
          setMeasurementMode(null);
          setSelectedObject(null);
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const loadDemo = () => {
    const session = getDemoSession(sessionId);
    if (!session) {
      navigate('/demo', { replace: true });
      return;
    }
    setCurrentSession(session);
    setAnnotations(session.annotations);
    session.chat.forEach(addChatMessage);
    setActiveUsers(session.participants.map((p) => p.userId._id));
    setShapes([]);
    applyModelState();
    setSavedDrawings([]);
    setConnected(true);
    setIsLoading(false);
  };

  const loadSession = async () => {
    try {
      setIsLoading(true);
      setLoadError('');
      const response = await sessionAPI.getById(sessionId);
      const session = response.data.data.session;

      setCurrentSession(session);
      setShapes(session.shapes || []);
      applyModelState(session.modelState);
      setSavedDrawings(toStrokes(session.drawings));

      const [fileRes, annotationsRes] = await Promise.all([
        fileAPI.getMetadata(session.fileId),
        sessionAPI.getAnnotations(sessionId)
      ]);
      setFileUrl(fileAPI.getStreamUrl(session.fileId));
      setFileType(fileRes.data.data.file.fileType);
      setAnnotations(annotationsRes.data.data.annotations || []);
    } catch (error) {
      setLoadError(getErrorMessage(error, 'Failed to load session'));
    } finally {
      setIsLoading(false);
    }
  };

  // Sent when we enter the session, also after a lost connection: show the saved state
  const handleSessionJoined = (data) => {
    if (data.session._id !== sessionId) return;
    setCurrentSession(data.session);
    setAnnotations(data.annotations || []);
    setActiveUsers(data.activeUsers || []);
    setShapes(data.session.shapes || []);
    applyModelState(data.session.modelState);
    setSavedDrawings(toStrokes(data.session.drawings));
    setConnected(true);
  };

  const handleSessionDeleted = ({ userId }) => {
    if (userId === user._id) return; // our own delete already goes back to the dashboard
    toast.error('The owner deleted this session');
    navigate('/dashboard');
  };

  const applyModelState = (modelState) => {
    const { transform, material } = readModelState(modelState);
    setModelTransform(transform);
    setModelMaterial(material);
  };

  const handleAnnotationCreated = ({ annotation }) => {
    addAnnotationToStore(annotation);
    const isMine = refId(annotation.userId) === user._id;
    toast.success(isMine ? 'Annotation added' : `${annotation.userId?.name || 'Someone'} added an annotation`);
  };

  const handleCameraMove = (data) => {
    if (shareViewRef.current && data.userId !== user._id) {
      setExternalCamera(data.camera);
    }
  };

  const handleUserJoined = ({ userId, user: person, role }) => {
    addActiveUser(userId);
    updateCurrentSession((session) => ({
      participants: [
        ...session.participants.filter((p) => refId(p.userId) !== userId),
        { userId: person, role }
      ]
    }));
    if (userId !== user._id) toast.success(`${person.name} joined the session`);
  };

  const handleSocketError = (data) => {
    toast.error(data.message || 'Something went wrong');
  };

  // Shape changes made by other people in the session
  const handleShapeAdded = ({ shape }) => {
    setShapes(prev => (prev.some(s => s.id === shape.id) ? prev : [...prev, shape]));
  };

  const handleShapeUpdated = ({ shapeId, changes }) => {
    setShapes(prev => prev.map(s => (s.id === shapeId ? mergeShapeChanges(s, changes) : s)));
  };

  const handleShapeDeleted = ({ shapeId }) => {
    setShapes(prev => prev.filter(s => s.id !== shapeId));
    setSelectedObject(prev => (prev === shapeId ? null : prev));
  };

  // Saved shapes, sent when the server refuses one of our changes
  const handleShapesSync = ({ shapes: savedShapes }) => {
    setShapes(savedShapes || []);
    setSelectedObject(prev => (
      prev === MODEL_ID || (savedShapes || []).some(s => s.id === prev) ? prev : null
    ));
  };

  // Model changes made by other people in the session
  const handleModelUpdated = ({ changes }) => {
    const { position, rotation, scale, material } = changes;
    setModelTransform(prev => ({
      position: position || prev.position,
      rotation: rotation || prev.rotation,
      scale: scale || prev.scale
    }));
    if (material) setModelMaterial(material);
  };

  // Saved model state, sent when the server refuses one of our changes
  const handleModelSync = ({ modelState }) => {
    applyModelState(modelState);
  };

  const sendSceneUpdate = (objectId, changes) => {
    if (objectId === MODEL_ID) {
      updateModel(sessionId, changes);
    } else {
      updateShape(sessionId, objectId, changes);
    }
  };

  // Batch edits per object (model or shape) and send them at most every SCENE_SYNC_INTERVAL_MS
  const queueSceneUpdate = (objectId, changes) => {
    const pending = pendingSceneUpdates.current[objectId] || { changes: {}, timer: null };
    pending.changes = { ...pending.changes, ...changes };

    if (!pending.timer) {
      pending.timer = setTimeout(() => {
        const queued = pendingSceneUpdates.current[objectId];
        delete pendingSceneUpdates.current[objectId];
        if (queued) sendSceneUpdate(objectId, queued.changes);
      }, SCENE_SYNC_INTERVAL_MS);
    }

    pendingSceneUpdates.current[objectId] = pending;
  };

  const flushSceneUpdates = () => {
    Object.entries(pendingSceneUpdates.current).forEach(([objectId, pending]) => {
      clearTimeout(pending.timer);
      sendSceneUpdate(objectId, pending.changes);
    });
    pendingSceneUpdates.current = {};
  };

  const cancelSceneUpdate = (objectId) => {
    clearTimeout(pendingSceneUpdates.current[objectId]?.timer);
    delete pendingSceneUpdates.current[objectId];
  };

  const handleCameraChange = (cameraData) => {
    if (shareViewRef.current) sendCameraMove(sessionId, cameraData);
  };

  const handleToggleShareView = () => {
    setShareView(!shareView);
    setExternalCamera(null); // don't jump back to an old view when turning it on again
  };

  // The viewer reports the 3D point clicked on the model or a shape
  const handleAnnotationPoint = (point) => {
    if (!annotationMode) return;
    setPendingAnnotationCoords(point);
  };

  const handleToggleAnnotationMode = () => {
    const next = !annotationMode;
    setAnnotationMode(next);
    if (next) {
      setMeasurementMode(null);
    } else {
      setPendingAnnotationCoords(null);
    }
  };

  const handleAddAnnotation = () => {
    if (!pendingAnnotationCoords) {
      toast.error('Please click on the 3D model first');
      return;
    }

    if (!annotationText.trim()) {
      toast.error('Please enter annotation text');
      return;
    }

    if (demo) {
      handleAnnotationCreated({
        annotation: {
          _id: `demo-annotation-${Date.now()}`,
          userId: user,
          coords: pendingAnnotationCoords,
          text: annotationText.trim(),
          color: annotationColor,
          createdAt: new Date().toISOString()
        }
      });
    } else {
      addAnnotation(sessionId, pendingAnnotationCoords, annotationText.trim(), annotationColor, 'point');
    }

    // Reset
    setAnnotationText('');
    setPendingAnnotationCoords(null);
    setAnnotationMode(false);
  };

  // Viewer controls handlers
  const handleTransformModeChange = (mode) => {
    const next = transformMode === mode ? null : mode;
    setTransformMode(next);
    if (next) {
      setMeasurementMode(null);
      // Transform the model when nothing else is selected
      if (!selectedObject) setSelectedObject(MODEL_ID);
    }
  };

  // Owners and editors can change the model and shapes; viewers see them update live (the server enforces this too)
  const isOwner = refId(currentSession?.owner) === user._id;
  const hasEditRole = isOwner || !!currentSession?.participants?.some(p => (
    refId(p.userId) === user._id && (p.role === 'owner' || p.role === 'editor')
  ));
  // Changes made while offline could not be saved, so editing waits for the connection
  const canEditScene = hasEditRole && isLive;
  const editLockReason = hasEditRole
    ? 'Editing is paused until the connection is back.'
    : 'View-only for you. Ask the owner for editor access.';

  // Materials edit the selected shape, otherwise the model
  const selectedShape = shapes.find((s) => s.id === selectedObject);
  const activeMaterial = selectedShape
    ? { ...DEFAULT_SHAPE_MATERIAL, color: selectedShape.color, ...selectedShape.material }
    : { ...(modelInfo?.material || FALLBACK_MODEL_MATERIAL), ...modelMaterial };

  const updateShapeMaterial = (shapeId, material) => {
    setShapes(prev => prev.map(s => (s.id === shapeId ? { ...s, material } : s)));
    queueSceneUpdate(shapeId, { material });
  };

  const updateModelMaterial = (material) => {
    setModelMaterial(material);
    queueSceneUpdate(MODEL_ID, { material });
  };

  const handleMaterialChange = (updated, property) => {
    if (!canEditScene) return;
    if (selectedShape) {
      updateShapeMaterial(selectedShape.id, updated);
    } else {
      // Only override what was changed so the model keeps its other original values
      updateModelMaterial({ ...modelMaterial, [property]: updated[property] });
    }
  };

  const handleMaterialReset = () => {
    if (!canEditScene) return;
    if (selectedShape) {
      updateShapeMaterial(selectedShape.id, { ...DEFAULT_SHAPE_MATERIAL, color: selectedShape.color });
    } else {
      updateModelMaterial({});
    }
  };

  const handleMeasurementStart = (mode) => {
    const next = measurementMode === mode ? null : mode;
    setMeasurementMode(next);
    if (next) {
      setTransformMode(null);
      setAnnotationMode(false);
      setPendingAnnotationCoords(null);
    }
  };

  const handleLightingChange = (newLighting) => {
    setLighting(newLighting);
  };

  const handleLayerToggle = (layer, visible) => {
    setLayers(prev => ({ ...prev, [layer]: visible }));
  };

  const handleResetCamera = () => {
    if (viewerRef.current && viewerRef.current.resetCamera) {
      viewerRef.current.resetCamera();
      toast.success('Camera reset');
    }
  };

  const handleCreateShape = ({ type, name, params, color }) => {
    // Size new shapes relative to the model and line them up to its right
    const bounds = modelInfo?.bounds;
    const size = bounds ? bounds.maxDim * 0.3 : 1;
    const index = shapes.length;
    const position = bounds
      ? [bounds.max[0] + size * (0.8 + 1.3 * index), bounds.center[1], bounds.center[2]]
      : [1.5 * (index + 1), 0, 0];

    // Number after the highest existing "<Name> N" so names stay unique across collaborators
    const used = shapes
      .map(s => s.name?.match(new RegExp(`^${name} (\\d+)$`))?.[1])
      .filter(Boolean)
      .map(Number);
    const number = used.length ? Math.max(...used) + 1 : 1;

    const newShape = {
      id: `shape-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      type,
      name: `${name} ${number}`,
      params,
      color,
      material: { ...DEFAULT_SHAPE_MATERIAL, color },
      position,
      rotation: [0, 0, 0],
      scale: [size, size, size],
      createdBy: user._id,
      createdAt: new Date()
    };
    setShapes(prev => [...prev, newShape]);
    setSelectedObject(newShape.id);
    addShape(sessionId, newShape);
  };

  // While dragging the model or a shape: send the live transform to others without re-rendering locally
  const handleObjectTransforming = (objectId, transform) => {
    queueSceneUpdate(objectId, transform);
  };

  // Drag finished: keep the final transform in state and send it
  const handleObjectTransform = (objectId, transform) => {
    if (objectId === MODEL_ID) {
      setModelTransform(transform);
    } else {
      setShapes(prev => prev.map(s => (s.id === objectId ? { ...s, ...transform } : s)));
    }
    queueSceneUpdate(objectId, transform);
  };

  const handleDeleteShape = (shapeId) => {
    if (!canEditScene) return;
    cancelSceneUpdate(shapeId);
    setShapes(prev => prev.filter(s => s.id !== shapeId));
    if (selectedObject === shapeId) {
      setSelectedObject(null);
    }
    deleteShape(sessionId, shapeId);
    toast.success('Shape deleted');
  };

  const sceneObjects = [
    { id: MODEL_ID, label: 'Model', kind: 'model' },
    ...shapes.map(s => ({ id: s.id, label: s.name, kind: 'shape', color: s.material?.color || s.color }))
  ];

  const handleDeleteAnnotation = async (annotationId) => {
    if (!confirm('Delete this annotation?')) return;
    
    if (demo) {
      removeAnnotation(annotationId);
      return;
    }

    try {
      await annotationAPI.delete(annotationId);
      removeAnnotation(annotationId);
      toast.success('Annotation deleted');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete annotation'));
    }
  };

  const handleDeleteSession = async () => {
    if (!confirm('Are you sure you want to delete this session? This action cannot be undone.')) return;
    
    try {
      await sessionAPI.delete(sessionId);
      toast.success('Session deleted');
      navigate('/dashboard');
    } catch (error) {
      toast.error(getErrorMessage(error, 'Failed to delete session'));
    }
  };

  const closeInviteModal = useCallback(() => setShowInviteModal(false), []);

  const handleSendChat = () => {
    const message = chatInput.trim();
    if (!message || !isLive) return;

    if (demo) {
      addChatMessage({ messageId: `demo-chat-${Date.now()}`, userId: user._id, user, message, timestamp: Date.now() });
    } else {
      sendChatMessage(sessionId, message);
    }
    setChatInput('');
  };

  // Save the current view so the session opens like this for everyone; everything else is saved as it happens
  const handleSaveSession = () => {
    const camera = viewerRef.current?.getCamera();
    if (camera) saveSession(sessionId, camera);
  };

  const handleDownloadSnapshot = () => {
    const picture = viewerRef.current?.snapshot();
    if (!picture) return;
    picture.toBlob((blob) => {
      if (!blob) {
        toast.error('Failed to create the snapshot');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(currentSession?.name || 'session').replace(/[\\/:*?"<>|]/g, '-')}-snapshot.png`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast.success('Snapshot downloaded');
    });
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-white border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white text-lg">Loading session...</p>
        </div>
      </div>
    );
  }

  if (loadError || !currentSession) {
    return (
      <div className="min-h-screen bg-dark-bg-primary flex items-center justify-center p-6">
        <div className="max-w-md text-center">
          <AlertCircle className="w-14 h-14 text-red-400 mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-white mb-2">Couldn&apos;t open this session</h1>
          <p className="text-white/70 mb-6">{loadError || 'Session not found'}</p>
          <div className="flex flex-col sm:flex-row justify-center gap-3">
            <button onClick={loadSession} className="btn btn-primary">Try again</button>
            <Link to="/dashboard" className="btn btn-secondary">Back to dashboard</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="h-dvh flex flex-col bg-dark-bg-primary">
      {/* Invite Modal */}
      <InviteModal
        isOpen={showInviteModal}
        onClose={closeInviteModal}
        sessionId={sessionId}
        sessionName={currentSession?.name || 'Session'}
      />

      {demo && (
        <div className="bg-cosmic-600 text-white text-sm px-4 py-1.5 text-center">
          Demo: try everything, nothing is saved.{' '}
          <Link to="/register" className="underline font-medium">Create a free account</Link> to use your own models.
        </div>
      )}

      {showOffline && !isLive && (
        <div role="status" className="bg-amber-600 text-white text-sm px-4 py-1.5 text-center">
          Connection lost. Reconnecting... Chat and editing are paused until then.
        </div>
      )}
      
      {/* Header */}
      <div className="bg-dark-surface-primary/95 backdrop-blur-xl border-b border-dark-border-default px-3 sm:px-6 py-3 sm:py-4 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <button
            onClick={() => navigate(demo ? '/demo' : '/dashboard')}
            className="shrink-0 p-2 rounded-lg bg-dark-surface-tertiary hover:bg-dark-surface-tertiary/80 text-dark-text-secondary hover:text-white transition-all duration-200"
            title={demo ? 'Back to demo sessions' : 'Back to Dashboard'}
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg sm:text-xl font-bold text-dark-text-primary tracking-tight truncate">{currentSession?.name}</h1>
            <div className="flex items-center space-x-3 mt-1 whitespace-nowrap">
              <span className="inline-flex items-center text-xs font-medium text-dark-text-tertiary">
                <span className={`w-2 h-2 rounded-full mr-1.5 animate-pulse ${isLive ? 'bg-green-500' : 'bg-amber-500'}`}></span>
                {isLive ? `${activeUsers.length} active` : 'Connecting...'}
              </span>
              <span className="text-dark-text-muted">•</span>
              <span className="text-xs font-medium text-dark-text-tertiary">
                {annotations.length} {annotations.length === 1 ? 'annotation' : 'annotations'}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Primary Actions */}
          <div className="flex items-center gap-2 pr-2 border-r border-dark-border-subtle">
            {isOwner && !demo && <button
              onClick={() => setShowInviteModal(true)}
              className="px-3 lg:px-4 py-2 bg-gradient-to-r from-green-600 to-green-500 text-white rounded-lg hover:from-green-700 hover:to-green-600 transition-all duration-200 flex items-center gap-2 shadow-lg shadow-green-600/20 font-medium"
              title="Invite Collaborators"
            >
              <UserPlus className="w-4 h-4" />
              <span className="text-sm hidden lg:inline">Invite</span>
            </button>}
            <button
              onClick={handleToggleAnnotationMode}
              disabled={!isLive}
              aria-pressed={annotationMode}
              className={`disabled:opacity-50 disabled:cursor-not-allowed px-3 lg:px-4 py-2 rounded-lg transition-all duration-200 flex items-center gap-2 font-medium ${
                annotationMode
                  ? 'bg-cosmic-600 text-white shadow-lg shadow-cosmic-600/30 ring-2 ring-cosmic-500/50'
                  : 'bg-dark-surface-tertiary text-dark-text-secondary hover:bg-dark-surface-tertiary/80 hover:text-white'
              }`}
              title="Toggle Annotation Mode"
            >
              <Tag className="w-4 h-4" />
              <span className="text-sm hidden lg:inline">Annotate</span>
            </button>
          </div>

          {/* Secondary Actions */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowControls(!showControls)}
              className={`p-2 rounded-lg transition-all duration-200 ${
                showControls
                  ? 'bg-cosmic-600/20 text-white ring-1 ring-cosmic-500/50'
                  : 'bg-dark-surface-tertiary text-dark-text-secondary hover:bg-dark-surface-tertiary/80 hover:text-white'
              }`}
              title={showControls ? 'Hide viewer controls' : 'Show viewer controls'}
              aria-pressed={showControls}
            >
              <PanelLeft className="w-5 h-5" />
            </button>
            <button
              onClick={() => setShowSidebar(!showSidebar)}
              className={`p-2 rounded-lg transition-all duration-200 ${
                showSidebar
                  ? 'bg-cosmic-600/20 text-white ring-1 ring-cosmic-500/50'
                  : 'bg-dark-surface-tertiary text-dark-text-secondary hover:bg-dark-surface-tertiary/80 hover:text-white'
              }`}
              title={showSidebar ? 'Hide chat & annotations' : 'Show chat & annotations'}
              aria-pressed={showSidebar}
            >
              <PanelRight className="w-5 h-5" />
            </button>
            {hasEditRole && !demo && <button
              onClick={handleSaveSession}
              disabled={!isLive}
              className="disabled:opacity-50 disabled:cursor-not-allowed p-2 bg-dark-surface-tertiary text-dark-text-secondary rounded-lg hover:bg-dark-surface-tertiary/80 hover:text-white transition-all duration-200"
              title="Save this view as the starting view for everyone"
            >
              <Save className="w-5 h-5" />
            </button>}
            <button
              onClick={handleDownloadSnapshot}
              className="p-2 bg-dark-surface-tertiary text-dark-text-secondary rounded-lg hover:bg-dark-surface-tertiary/80 hover:text-white transition-all duration-200"
              title="Download Snapshot"
            >
              <Download className="w-5 h-5" />
            </button>
            <button
              onClick={() => {
                const isOpen = showSidebar && sidebarTab === 'people';
                setSidebarTab('people');
                setShowSidebar(!isOpen);
              }}
              className="p-2 bg-dark-surface-tertiary text-dark-text-secondary rounded-lg hover:bg-dark-surface-tertiary/80 hover:text-white transition-all duration-200 relative"
              title="View Participants"
            >
              <Users className="w-5 h-5" />
              {activeUsers.length > 0 && (
                <span className="absolute -top-1 -right-1 w-5 h-5 bg-cosmic-600 text-white text-xs font-bold rounded-full flex items-center justify-center">
                  {activeUsers.length}
                </span>
              )}
            </button>
            {isOwner && !demo && (
              <button
                onClick={handleDeleteSession}
                className="p-2 bg-red-600/10 text-red-400 rounded-lg hover:bg-red-600 hover:text-white transition-all duration-200"
                title="Delete Session"
              >
                <Trash2 className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="relative flex-1 flex overflow-hidden min-h-0">
        {/* Viewer controls (on narrow screens the side panels lie over the 3D view) */}
        <div className={`${showControls ? 'flex' : 'hidden'} absolute inset-y-0 left-0 z-30 md:static w-60 xl:w-64 shrink-0 bg-dark-surface-primary/95 backdrop-blur-xl border-r border-dark-border-default flex-col shadow-2xl overflow-y-auto`}>
          <ViewerControls
            onTransformModeChange={handleTransformModeChange}
            onMaterialChange={handleMaterialChange}
            onMaterialReset={handleMaterialReset}
            onMeasurementStart={handleMeasurementStart}
            onLightingChange={handleLightingChange}
            onLayerToggle={handleLayerToggle}
            onResetCamera={handleResetCamera}
            shareView={demo ? undefined : shareView}
            onToggleShareView={handleToggleShareView}
            onSelectObject={setSelectedObject}
            onDeleteObject={handleDeleteShape}
            canEditScene={canEditScene}
            materialReadOnly={!canEditScene}
            objects={sceneObjects}
            selectedObject={selectedObject}
            materialTarget={selectedShape ? selectedShape.name : 'Model'}
            transformMode={transformMode}
            measurementMode={measurementMode}
            layers={layers}
            material={activeMaterial}
            lighting={lighting}
          />
        </div>

        {/* 3D Viewer (min-w-0 lets it shrink; otherwise the canvas width squeezes the side panels to nothing) */}
        <div className="flex-1 relative min-w-0">
          {(demo || (fileUrl && fileType)) && (
            <>
              <Viewer3D
                ref={viewerRef}
                url={fileUrl}
                fileType={fileType}
                authToken={token}
                createModel={demo ? DEMO_MODELS[sessionId] : undefined}
                offline={demo}
                initialCamera={readSavedCamera(currentSession?.cameraState)}
                annotations={annotations}
                onCameraChange={handleCameraChange}
                externalCamera={externalCamera}
                sessionId={sessionId}
                shapes={shapes}
                selectedObject={selectedObject}
                onSelectObject={setSelectedObject}
                onObjectTransform={handleObjectTransform}
                onObjectTransforming={handleObjectTransforming}
                canEditScene={canEditScene}
                editLockReason={editLockReason}
                canDraw={isLive}
                isOwner={isOwner}
                modelTransform={modelTransform}
                modelMaterial={modelMaterial}
                savedDrawings={savedDrawings}
                lighting={lighting}
                measurementMode={measurementMode}
                onMeasurementModeChange={setMeasurementMode}
                transformMode={transformMode}
                annotationMode={annotationMode}
                onAnnotationPoint={handleAnnotationPoint}
                onModelLoaded={setModelInfo}
                layers={layers}
              />

              {/* Shape Creator */}
              <div className="absolute top-4 left-4 z-10">
                <ShapeCreator onCreateShape={handleCreateShape} disabled={!canEditScene} disabledReason={editLockReason} />
              </div>
            </>
          )}
          
          {annotationMode && (
            <div className="absolute top-16 left-1/2 transform -translate-x-1/2 w-max max-w-[calc(100%-2rem)] sm:max-w-md bg-gradient-to-r from-yellow-500 to-orange-500 text-white p-4 rounded-xl z-20 shadow-2xl border border-yellow-400/30 backdrop-blur-sm">
              <div className="flex items-start space-x-3">
                <div className="p-2 bg-white/20 rounded-lg">
                  <Tag className="w-5 h-5" />
                </div>
                <div>
                  <p className="font-bold text-lg">Annotation Mode Active</p>
                  <p className="text-sm text-white/90 mt-1">Click on the 3D model to place an annotation marker</p>
                </div>
              </div>
            </div>
          )}

          {pendingAnnotationCoords && (
            <div className="absolute bottom-4 left-4 right-4 z-30 max-w-md bg-dark-surface-primary/95 backdrop-blur-xl p-5 rounded-xl border border-dark-border-default shadow-2xl">
              <h3 className="text-dark-text-primary font-bold text-lg mb-4">Add Annotation</h3>
              <input
                type="text"
                placeholder="Enter annotation text..."
                aria-label="Annotation text"
                autoFocus
                maxLength={MAX_ANNOTATION_LENGTH}
                value={annotationText}
                onKeyDown={(e) => e.key === 'Enter' && handleAddAnnotation()}
                onChange={(e) => setAnnotationText(e.target.value)}
                className="w-full px-4 py-3 bg-dark-surface-tertiary text-dark-text-primary placeholder-dark-text-muted rounded-lg mb-4 border border-dark-border-subtle focus:border-cosmic-500 focus:ring-2 focus:ring-cosmic-500/20 focus:outline-none transition-all"
              />
              <div className="flex items-center space-x-3 mb-4">
                <label className="text-dark-text-secondary text-sm font-medium">Color:</label>
                <input
                  type="color"
                  value={annotationColor}
                  onChange={(e) => setAnnotationColor(e.target.value)}
                  className="w-12 h-12 rounded-lg cursor-pointer border-2 border-dark-border-default"
                />
                <span className="text-sm font-mono text-dark-text-tertiary">{annotationColor}</span>
              </div>
              <div className="flex space-x-3">
                <button
                  onClick={handleAddAnnotation}
                  className="flex-1 px-5 py-3 bg-gradient-to-r from-cosmic-600 to-cosmic-500 text-white rounded-lg hover:from-cosmic-700 hover:to-cosmic-600 transition-all duration-200 font-medium shadow-lg shadow-cosmic-600/30"
                >
                  Add Annotation
                </button>
                <button
                  onClick={() => {
                    setPendingAnnotationCoords(null);
                    setAnnotationMode(false);
                  }}
                  className="px-5 py-3 bg-dark-surface-tertiary text-dark-text-secondary rounded-lg hover:bg-dark-surface-tertiary/80 hover:text-white transition-all duration-200 font-medium"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className={`${showSidebar ? 'flex' : 'hidden'} absolute inset-y-0 right-0 z-30 lg:static w-72 xl:w-80 shrink-0 bg-dark-surface-primary/95 backdrop-blur-xl border-l border-dark-border-default flex-col shadow-2xl`}>
          {/* Tabs */}
          <div role="tablist" className="flex border-b border-dark-border-subtle bg-dark-surface-secondary/50">
            {SIDEBAR_TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                role="tab"
                aria-selected={sidebarTab === id}
                onClick={() => setSidebarTab(id)}
                className={`flex-1 px-1 py-2.5 text-xs font-medium flex flex-col items-center gap-1 transition-all duration-200 relative ${
                  sidebarTab === id
                    ? 'bg-dark-surface-tertiary text-dark-text-primary shadow-inner'
                    : 'text-dark-text-tertiary hover:text-dark-text-primary hover:bg-dark-surface-secondary/30'
                }`}
              >
                <Icon className="w-4 h-4" />
                {label}
                {sidebarTab === id && <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-cosmic-600"></span>}
              </button>
            ))}
          </div>

          {/* Content */}
          {sidebarTab === 'notes' && (
            <SessionNotes sessionId={sessionId} isOwner={isOwner} demoNotes={demo ? currentSession?.notes : undefined} />
          )}
          {sidebarTab === 'people' && (
            <ParticipantsPanel
              participants={currentSession?.participants}
              activeUsers={activeUsers}
              currentUserId={user._id}
            />
          )}
          {(sidebarTab === 'chat' || sidebarTab === 'annotations') && (
            <>
              <div className="flex-1 overflow-y-auto p-4">
                {sidebarTab === 'chat' && (
                  <div className="space-y-3">
                  {chatMessages.length === 0 ? (
                    <div className="text-center py-12">
                      <MessageSquare className="w-12 h-12 text-dark-text-muted mx-auto mb-3 opacity-50" />
                      <p className="text-dark-text-tertiary text-sm">No messages yet</p>
                      <p className="text-dark-text-muted text-xs mt-1">Start the conversation</p>
                    </div>
                  ) : (
                    chatMessages.map((msg) => (
                      <div key={msg.messageId} className="bg-dark-surface-secondary/50 rounded-lg p-3 hover:bg-dark-surface-secondary/70 transition-colors">
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="font-semibold text-dark-text-primary text-sm">
                            {msg.user?.name || 'Unknown'}
                          </span>
                          <span className="text-xs text-dark-text-muted">
                            {new Date(msg.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <p className="text-dark-text-secondary text-sm leading-relaxed whitespace-pre-wrap break-words">{msg.message}</p>
                      </div>
                    ))
                  )}
                  <div ref={chatEndRef} />
                  </div>
                )}

                {sidebarTab === 'annotations' && (
                  <div className="space-y-3">
                    {annotations.length === 0 ? (
                      <div className="text-center py-12">
                        <Tag className="w-12 h-12 text-dark-text-muted mx-auto mb-3 opacity-50" />
                        <p className="text-dark-text-tertiary text-sm">No annotations yet</p>
                        <p className="text-dark-text-muted text-xs mt-1">Add annotations to the model</p>
                      </div>
                    ) : (
                      annotations.map((annotation) => (
                        <div key={annotation._id} className="bg-dark-surface-secondary/50 rounded-lg p-3 group relative hover:bg-dark-surface-secondary/70 transition-all border border-dark-border-subtle hover:border-dark-border-default">
                          <div className="flex items-start space-x-3">
                            <div
                              className="w-5 h-5 rounded-full mt-0.5 ring-2 ring-dark-border-default flex-shrink-0"
                              style={{ backgroundColor: annotation.color }}
                            ></div>
                            <div className="flex-1 min-w-0">
                              <p className="font-semibold text-dark-text-primary text-sm">
                                {annotation.userId?.name || 'Unknown'}
                              </p>
                              <p className="text-dark-text-secondary text-sm mt-1.5 leading-relaxed break-words">{annotation.text}</p>
                              <p className="text-xs text-dark-text-muted mt-2">
                                {new Date(annotation.createdAt).toLocaleString()}
                              </p>
                            </div>
                            {(annotation.userId?._id === user._id || isOwner) && (
                              <button
                                onClick={() => handleDeleteAnnotation(annotation._id)}
                                className="lg:opacity-0 lg:group-hover:opacity-100 focus:opacity-100 transition-all p-1.5 hover:bg-red-600/20 hover:text-red-400 rounded-lg flex-shrink-0"
                                title="Delete annotation"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </div>

              {/* Chat input */}
              {sidebarTab === 'chat' && (
                <div className="p-4 border-t border-dark-border-subtle bg-dark-surface-secondary/30">
                  <div className="flex space-x-2">
                    <input
                      type="text"
                      placeholder={isLive ? 'Type a message...' : 'Waiting for connection...'}
                      aria-label="Message"
                      maxLength={MAX_CHAT_LENGTH}
                      disabled={!isLive}
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && handleSendChat()}
                      className="flex-1 min-w-0 px-4 py-3 bg-dark-surface-tertiary text-dark-text-primary placeholder-dark-text-muted rounded-lg border border-dark-border-subtle focus:border-cosmic-500 focus:ring-2 focus:ring-cosmic-500/20 focus:outline-none transition-all"
                    />
                    <button
                      onClick={handleSendChat}
                      disabled={!isLive || !chatInput.trim()}
                      aria-label="Send Message"
                      className="disabled:opacity-50 disabled:cursor-not-allowed shrink-0 px-4 py-3 bg-gradient-to-r from-cosmic-600 to-cosmic-500 text-white rounded-lg hover:from-cosmic-700 hover:to-cosmic-600 transition-all duration-200 shadow-lg shadow-cosmic-600/20"
                      title="Send Message"
                    >
                      <Send className="w-5 h-5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Session;
