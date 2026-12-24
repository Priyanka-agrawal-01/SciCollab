import { useCallback, useEffect, useState, useRef } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Camera, Link2, MapPin, MessageSquare, PanelRight, Save, Send, Trash2, Unlink2, UserPlus, X } from 'lucide-react';
import Avatar from '../components/Avatar';
import InviteModal from '../components/InviteModal';
import LightPanel from '../components/LightPanel';
import MaterialPanel from '../components/MaterialPanel';
import ObjectsPanel from '../components/ObjectsPanel';
import PageLoader from '../components/PageLoader';
import ParticipantsPanel from '../components/ParticipantsPanel';
import SessionNotes from '../components/SessionNotes';
import SessionToolbar from '../components/SessionToolbar';
import ShapeCreator from '../components/ShapeCreator';
import ToolCard from '../components/ToolCard';
import { ColorField } from '../components/ToolFields';
import Viewer3D from '../components/Viewer3D';
import useSessionStore from '../store/sessionStore';
import useAuthStore from '../store/authStore';
import { sessionAPI, fileAPI, annotationAPI, getErrorMessage } from '../utils/api';
import { MODEL_ID, DEFAULT_SHAPE_MATERIAL } from '../utils/scene';
import { demoUser, getDemoSession } from '../utils/demoData';
import { DEMO_MODELS } from '../utils/demoModels';
import { groupMeasurements } from '../utils/measure';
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
  { id: 'chat', label: 'Chat' },
  { id: 'annotations', label: 'Annotations' },
  { id: 'notes', label: 'Notes' },
  { id: 'people', label: 'People' }
];

const TRANSFORM_TOOLS = { translate: 'Move', rotate: 'Rotate', scale: 'Scale' };

const formatTime = (time) => new Date(time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const formatDateTime = (time) => new Date(time).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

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
  const [annotationText, setAnnotationText] = useState('');
  const [annotationColor, setAnnotationColor] = useState('#ff4a12');
  const [pendingAnnotationCoords, setPendingAnnotationCoords] = useState(null);
  const [externalCamera, setExternalCamera] = useState(null);
  const [shareView, setShareView] = useState(true); // move together with the others' cameras
  const shareViewRef = useRef(shareView);
  shareViewRef.current = shareView;
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showSidebar, setShowSidebar] = useState(() => window.innerWidth >= 1024); // hidden on narrow windows

  // One tool is in use at a time: 'translate', 'rotate', 'scale', 'distance', 'angle', 'annotate', 'draw' or null
  const [activeTool, setActiveTool] = useState(null);
  const [openPanel, setOpenPanel] = useState(null); // 'shapes', 'material', 'light', 'objects' or null
  const [measurePoints, setMeasurePoints] = useState([]);
  const [drawColor, setDrawColor] = useState('#1f6feb');
  const transformMode = TRANSFORM_TOOLS[activeTool] ? activeTool : null;
  const measurementMode = activeTool === 'distance' || activeTool === 'angle' ? activeTool : null;
  const annotationMode = activeTool === 'annotate';
  const isDrawing = activeTool === 'draw';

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
    // Drawings and annotations made now would be lost
    setActiveTool((tool) => (tool === 'draw' || tool === 'annotate' ? null : tool));
    const timer = setTimeout(() => setShowOffline(true), 3000);
    return () => clearTimeout(timer);
  }, [isLive]);

  // Show/hide the side panel when the window crosses the size breakpoint (the button works in between)
  useEffect(() => {
    const sidebarQuery = window.matchMedia('(min-width: 1024px)');
    const syncSidebar = (e) => setShowSidebar(e.matches);
    sidebarQuery.addEventListener('change', syncSidebar);
    return () => sidebarQuery.removeEventListener('change', syncSidebar);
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
          selectTool('translate');
          break;
        case 'r':
          selectTool('rotate');
          break;
        case 's':
          selectTool('scale');
          break;
        case 'delete':
        case 'backspace':
          if (canEditScene && selectedObject && selectedObject !== MODEL_ID) handleDeleteShape(selectedObject);
          break;
        case 'escape':
          selectTool(null);
          setOpenPanel(null);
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
    if (annotationMode) setPendingAnnotationCoords(point);
  };

  // Choosing the active tool again turns it off
  const selectTool = (tool) => {
    const next = activeTool === tool ? null : tool;
    setActiveTool(next);
    setMeasurePoints([]);
    setPendingAnnotationCoords(null);
    // Transform the model when nothing else is selected
    if (TRANSFORM_TOOLS[next] && !selectedObject) setSelectedObject(MODEL_ID);
  };

  const handleAddAnnotation = () => {
    if (!pendingAnnotationCoords) {
      toast.error('Click a spot on the model first');
      return;
    }

    if (!annotationText.trim()) {
      toast.error('Write something first');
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
    selectTool(null);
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

  const handleLayerToggle = (layer, visible) => {
    setLayers(prev => ({ ...prev, [layer]: visible }));
  };

  const handleResetCamera = () => {
    if (viewerRef.current && viewerRef.current.resetCamera) {
      viewerRef.current.resetCamera();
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

  const handleClearDrawings = () => {
    if (confirm('Delete all drawings for everyone in this session?')) viewerRef.current?.clearDrawings();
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

  if (isLoading) return <PageLoader label="Loading session..." />;

  if (loadError || !currentSession) {
    return (
      <div className="flex min-h-dvh items-center justify-center p-5">
        <div className="panel max-w-md text-center">
          <h1 className="mb-2 text-2xl">Couldn&apos;t open this session</h1>
          <p className="mb-6 text-muted">{loadError || 'Session not found'}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <button onClick={loadSession} className="btn btn-primary">Try again</button>
            <Link to="/dashboard" className="btn btn-secondary">Back to dashboard</Link>
          </div>
        </div>
      </div>
    );
  }

  const onlinePeople = (currentSession.participants || [])
    .map((p) => p.userId)
    .filter((person) => person?._id && activeUsers.includes(person._id));

  const pointsPerMeasurement = measurementMode === 'angle' ? 3 : 2;
  const pointsLeft = pointsPerMeasurement - (measurePoints.length % pointsPerMeasurement);
  const measurements = measurementMode ? groupMeasurements(measurementMode, measurePoints).filter((g) => g.complete) : [];

  // What the active tool needs from the person using it
  const toolCard = {
    transform: () => (
      <ToolCard title={TRANSFORM_TOOLS[transformMode]} onClose={() => selectTool(null)}>
        <p className="text-sm text-muted">
          {!canEditScene
            ? editLockReason
            : selectedObject
              ? `Drag the coloured handles on ${selectedShape ? selectedShape.name : 'the model'}.`
              : 'Click the model or a shape.'}
        </p>
      </ToolCard>
    ),
    measure: () => (
      <ToolCard title={measurementMode === 'angle' ? 'Measure an angle' : 'Measure a distance'} onClose={() => selectTool(null)}>
        <p className="text-sm text-muted">
          {pointsLeft < pointsPerMeasurement
            ? `Click ${pointsLeft} more point${pointsLeft > 1 ? 's' : ''}.`
            : measurementMode === 'angle'
              ? 'Click three points on the model: start, corner, end.'
              : 'Click two points on the model or a shape.'}
        </p>
        {measurements.length > 0 && (
          <ol className="mt-3 max-h-40 space-y-1.5 overflow-y-auto">
            {measurements.map(({ label }, i) => (
              <li key={i} className="flex justify-between text-sm">
                <span className="text-muted">{i + 1}</span>
                <span className="font-mono">{label}</span>
              </li>
            ))}
          </ol>
        )}
        {measurePoints.length > 0 && (
          <button onClick={() => setMeasurePoints([])} className="btn mt-3 w-full bg-field text-sm hover:bg-line">
            Clear measurements
          </button>
        )}
      </ToolCard>
    ),
    annotate: () => (
      <ToolCard title="Annotate" onClose={() => selectTool(null)}>
        {pendingAnnotationCoords ? (
          <div className="space-y-3">
            <input
              type="text"
              placeholder="What should people see here?"
              aria-label="Annotation text"
              autoFocus
              maxLength={MAX_ANNOTATION_LENGTH}
              value={annotationText}
              onChange={(e) => setAnnotationText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleAddAnnotation();
                if (e.key === 'Escape') selectTool(null);
              }}
              className="input"
            />
            <ColorField label="Colour" value={annotationColor} onChange={setAnnotationColor} />
            <button onClick={handleAddAnnotation} className="btn btn-primary w-full">Add annotation</button>
          </div>
        ) : (
          <p className="text-sm text-muted">Click the spot on the model you want to write about.</p>
        )}
      </ToolCard>
    ),
    draw: () => (
      <ToolCard title="Draw" onClose={() => selectTool(null)}>
        <p className="mb-3 text-sm text-muted">Draw on the model or in the space around it. Close this to turn the model again.</p>
        <ColorField label="Pen colour" value={drawColor} onChange={setDrawColor} />
        {isOwner && (
          <button onClick={handleClearDrawings} className="btn mt-3 w-full bg-danger-soft text-sm text-danger hover:bg-[#fadcda]">
            <Trash2 className="h-4 w-4" />
            Clear all drawings
          </button>
        )}
      </ToolCard>
    )
  }[transformMode ? 'transform' : measurementMode ? 'measure' : activeTool];

  const closePanel = () => setOpenPanel(null);

  return (
    <div className="flex h-dvh flex-col bg-white">
      <InviteModal
        isOpen={showInviteModal}
        onClose={closeInviteModal}
        sessionId={sessionId}
        sessionName={currentSession.name}
      />

      {demo && (
        <p className="bg-ink px-4 py-2 text-center text-sm text-white">
          Demo: nothing is saved.{' '}
          <Link to="/register" className="font-medium underline underline-offset-4">Create an account</Link>
          <span className="hidden sm:inline"> to use your own models.</span>
        </p>
      )}

      {showOffline && !isLive && (
        <p role="status" className="bg-warn px-4 py-2 text-center text-sm text-white">
          Connection lost. Reconnecting... Chat and editing are paused until then.
        </p>
      )}

      <header className="flex flex-wrap items-center justify-end gap-1 border-b border-line px-2 py-2 sm:px-3">
        <div className="flex min-w-[8rem] flex-1 items-center gap-1">
          <button
            onClick={() => navigate(demo ? '/demo' : '/dashboard')}
            className="btn-icon"
            title={demo ? 'Back to the demo list' : 'Back to dashboard'}
            aria-label="Back"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <h1 className="truncate text-lg leading-tight" title={currentSession.name}>{currentSession.name}</h1>
            <p className="flex items-center gap-1.5 whitespace-nowrap text-xs text-muted">
              <span className={`h-2 w-2 rounded-full ${isLive ? 'bg-good' : 'bg-warn'}`}></span>
              {isLive ? `${activeUsers.length} active` : 'Connecting...'}
            </p>
          </div>
        </div>

        <button
          onClick={() => {
            const isOpen = showSidebar && sidebarTab === 'people';
            setSidebarTab('people');
            setShowSidebar(!isOpen);
          }}
          className="flex min-h-[44px] items-center -space-x-0.5 rounded-xl px-2 hover:bg-field"
          title="View participants"
          aria-label="View participants"
        >
          {onlinePeople.slice(0, 3).map((person) => (
            <Avatar key={person._id} id={person._id} name={person.name} className="h-8 w-8 text-xs ring-2 ring-white" />
          ))}
          {onlinePeople.length > 3 && (
            <span className="inline-flex h-8 min-w-[2rem] items-center justify-center rounded-full bg-field px-1.5 text-xs font-medium ring-2 ring-white">
              +{onlinePeople.length - 3}
            </span>
          )}
        </button>

        {isOwner && !demo && (
          <button onClick={handleDeleteSession} className="btn-icon text-danger enabled:hover:bg-danger-soft" title="Delete session" aria-label="Delete session">
            <Trash2 className="h-5 w-5" />
          </button>
        )}
        {hasEditRole && !demo && (
          <button
            onClick={handleSaveSession}
            disabled={!isLive}
            className="btn-icon"
            title="Save this view as the starting view for everyone"
            aria-label="Save this view"
          >
            <Save className="h-5 w-5" />
          </button>
        )}
        <button onClick={handleDownloadSnapshot} className="btn-icon" title="Download snapshot" aria-label="Download snapshot">
          <Camera className="h-5 w-5" />
        </button>
        {isOwner && !demo && (
          <button onClick={() => setShowInviteModal(true)} className="btn btn-primary mx-1" title="Invite collaborators">
            <UserPlus className="h-5 w-5" />
            Invite
          </button>
        )}
        <button
          onClick={() => setShowSidebar(!showSidebar)}
          className={`btn-icon ${showSidebar ? 'bg-field' : ''}`}
          title={showSidebar ? 'Hide chat and notes' : 'Show chat and notes'}
          aria-label="Chat and notes"
          aria-pressed={showSidebar}
        >
          <MessageSquare className="h-5 w-5 lg:hidden" />
          <PanelRight className="hidden h-5 w-5 lg:block" />
        </button>
      </header>

      <main className="relative flex min-h-0 flex-1 overflow-hidden">
        {/* min-w-0 lets the 3D view shrink; otherwise the canvas width squeezes the side panel to nothing */}
        <div className="relative flex min-w-0 flex-1 flex-col">
          <div className="relative min-h-0 flex-1 bg-stage">
            {(demo || (fileUrl && fileType)) && (
              <Viewer3D
                ref={viewerRef}
                url={fileUrl}
                fileType={fileType}
                authToken={token}
                createModel={demo ? DEMO_MODELS[sessionId] : undefined}
                offline={demo}
                initialCamera={readSavedCamera(currentSession.cameraState)}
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
                modelTransform={modelTransform}
                modelMaterial={modelMaterial}
                savedDrawings={savedDrawings}
                lighting={lighting}
                transformMode={transformMode}
                measurementMode={measurementMode}
                measurePoints={measurePoints}
                onMeasurePoint={(point) => setMeasurePoints((prev) => [...prev, point])}
                isDrawing={isDrawing}
                drawColor={drawColor}
                annotationMode={annotationMode}
                onAnnotationPoint={handleAnnotationPoint}
                onModelLoaded={setModelInfo}
                layers={layers}
              />
            )}

            {!demo && (
              <button
                onClick={handleToggleShareView}
                aria-pressed={shareView}
                title={shareView
                  ? 'Shared view is on: the model turns for everyone together. Click to look around on your own.'
                  : 'Shared view is off. Click to move together with the others.'}
                className="absolute right-3 top-3 z-10 flex min-h-[44px] items-center gap-2 rounded-xl bg-white px-3 text-sm font-medium shadow-float hover:bg-field"
              >
                {shareView ? <Link2 className="h-4 w-4" /> : <Unlink2 className="h-4 w-4" />}
                Shared view {shareView ? 'on' : 'off'}
              </button>
            )}

            {/* The selected shape */}
            {selectedShape && (
              <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] items-center rounded-xl bg-white pl-3 text-sm shadow-float md:bottom-3 md:left-1/2 md:top-auto md:-translate-x-1/2">
                <span className="mr-2 h-4 w-4 shrink-0 rounded-full ring-1 ring-black/15" style={{ backgroundColor: activeMaterial.color }}></span>
                <span className="truncate font-medium">{selectedShape.name}</span>
                {canEditScene && (
                  <button onClick={() => handleDeleteShape(selectedShape.id)} className="btn-icon ml-1 text-danger" title="Delete this shape (Del)" aria-label="Delete this shape">
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button onClick={() => setSelectedObject(null)} className="btn-icon text-muted" title="Deselect (Esc)" aria-label="Deselect">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>

          {/* Cards of the tool in use and the open panel: beside the toolbar, or between the model and the
              tools on phones, which have room for one of them */}
          <div className="max-h-[45%] shrink-0 overflow-y-auto md:pointer-events-none md:absolute md:left-[52px] md:top-0 md:z-20 md:flex md:max-h-full md:w-[20rem] md:flex-col md:gap-2 md:p-3 md:pb-6 md:pl-6 short:md:left-[94px]">
            {toolCard && <div className={openPanel ? 'hidden md:block' : ''}>{toolCard()}</div>}
            {openPanel === 'shapes' && (
              <ShapeCreator onCreateShape={handleCreateShape} isLocked={!canEditScene} lockReason={editLockReason} onClose={closePanel} />
            )}
            {openPanel === 'material' && (
              <MaterialPanel
                target={selectedShape ? selectedShape.name : 'Model'}
                material={activeMaterial}
                onChange={handleMaterialChange}
                onReset={handleMaterialReset}
                isLocked={!canEditScene}
                lockReason={editLockReason}
                onClose={closePanel}
              />
            )}
            {openPanel === 'light' && <LightPanel lighting={lighting} onChange={setLighting} onClose={closePanel} />}
            {openPanel === 'objects' && (
              <ObjectsPanel
                objects={sceneObjects}
                selectedObject={selectedObject}
                onSelect={setSelectedObject}
                onDelete={handleDeleteShape}
                canEdit={canEditScene}
                layers={layers}
                onLayerToggle={handleLayerToggle}
                onClose={closePanel}
              />
            )}
          </div>

          <SessionToolbar
            activeTool={activeTool}
            onToolChange={(tool) => { selectTool(tool); setOpenPanel(null); }}
            openPanel={openPanel}
            onPanelChange={setOpenPanel}
            onResetCamera={handleResetCamera}
            isLive={isLive}
          />
        </div>

        {/* Side panel (lies over the 3D view on narrow screens) */}
        <aside className={`${showSidebar ? 'flex' : 'hidden'} absolute inset-y-0 right-0 z-30 w-full shrink-0 flex-col border-l border-line bg-white sm:w-80 lg:static`}>
          <div role="tablist" aria-label="Side panel" className="flex justify-between p-2">
            {SIDEBAR_TABS.map(({ id, label }) => (
              <button
                key={id}
                role="tab"
                aria-selected={sidebarTab === id}
                onClick={() => setSidebarTab(id)}
                className={`min-h-[44px] rounded-xl px-2.5 text-sm font-medium transition-colors ${
                  sidebarTab === id ? 'bg-field text-ink' : 'text-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {sidebarTab === 'notes' && (
            <SessionNotes sessionId={sessionId} isOwner={isOwner} demoNotes={demo ? currentSession.notes : undefined} />
          )}

          {sidebarTab === 'people' && (
            <ParticipantsPanel
              participants={currentSession.participants}
              activeUsers={activeUsers}
              currentUserId={user._id}
            />
          )}

          {sidebarTab === 'annotations' && (
            <ul className="flex-1 space-y-4 overflow-y-auto p-4">
              {annotations.length === 0 && (
                <li className="py-10 text-center text-sm text-muted">
                  <MapPin className="mx-auto mb-3 h-7 w-7" />
                  No annotations yet. Pick Annotate and click a spot on the model.
                </li>
              )}
              {annotations.map((annotation) => (
                <li key={annotation._id} className="flex items-start gap-3">
                  <span className="mt-1 h-4 w-4 shrink-0 rounded-full ring-1 ring-black/15" style={{ backgroundColor: annotation.color }}></span>
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="font-semibold">{annotation.userId?.name || 'Unknown'}</p>
                    <p className="break-words">{annotation.text}</p>
                    <p className="mt-0.5 text-xs text-muted">{formatDateTime(annotation.createdAt)}</p>
                  </div>
                  {(annotation.userId?._id === user._id || isOwner) && (
                    <button
                      onClick={() => handleDeleteAnnotation(annotation._id)}
                      className="btn-icon -mr-2 -mt-2 text-muted enabled:hover:text-danger"
                      title="Delete annotation"
                      aria-label="Delete annotation"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {sidebarTab === 'chat' && (
            <>
              <div className="flex-1 overflow-y-auto p-4">
                {chatMessages.length === 0 ? (
                  <p className="py-10 text-center text-sm text-muted">
                    <MessageSquare className="mx-auto mb-3 h-7 w-7" />
                    No messages yet. Say hello.
                  </p>
                ) : (
                  <ul className="space-y-4">
                    {chatMessages.map((msg) => (
                      <li key={msg.messageId} className="flex gap-3">
                        <Avatar id={msg.user?._id || msg.userId} name={msg.user?.name || 'Unknown'} />
                        <div className="min-w-0 text-sm">
                          <p>
                            <span className="font-semibold">{msg.user?.name || 'Unknown'}</span>
                            <span className="ml-2 text-xs text-muted">{formatTime(msg.timestamp)}</span>
                          </p>
                          <p className="whitespace-pre-wrap break-words">{msg.message}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div ref={chatEndRef} />
              </div>
              <form
                onSubmit={(e) => { e.preventDefault(); handleSendChat(); }}
                className="m-3 flex items-center rounded-xl bg-field p-1.5 focus-within:ring-1 focus-within:ring-ink"
              >
                <input
                  type="text"
                  placeholder={isLive ? 'Write a message' : 'Waiting for connection...'}
                  aria-label="Message"
                  autoComplete="off"
                  maxLength={MAX_CHAT_LENGTH}
                  disabled={!isLive}
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  className="h-11 min-w-0 flex-1 bg-transparent px-2.5 placeholder-muted focus:outline-none"
                />
                <button type="submit" disabled={!isLive || !chatInput.trim()} aria-label="Send message" title="Send message" className="btn btn-primary w-11 px-0">
                  <Send className="h-5 w-5" />
                </button>
              </form>
            </>
          )}
        </aside>
      </main>
    </div>
  );
};

export default Session;
