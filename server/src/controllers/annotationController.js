import Annotation from '../models/Annotation.js';
import Session from '../models/Session.js';
import { errorDetail } from '../middleware/errorHandler.js';

// Keep everyone who has the session open up to date
const broadcast = (req, sessionId, event, data) => {
  req.app.get('io')?.to(sessionId.toString()).emit(event, { ...data, timestamp: Date.now() });
};

/**
 * Create annotation
 * POST /api/annotations
 */
export const createAnnotation = async (req, res) => {
  try {
    const { sessionId, coords, text, color, type, metadata } = req.body;

    // Verify session exists and user has access
    const session = await Session.findById(sessionId);
    
    if (!session) {
      return res.status(404).json({
        success: false,
        message: 'Session not found'
      });
    }

    if (!session.isParticipant(req.userId)) {
      return res.status(403).json({
        success: false,
        message: 'Not a participant of this session'
      });
    }

    if (!session.settings.allowAnnotations) {
      return res.status(403).json({
        success: false,
        message: 'Annotations are disabled for this session'
      });
    }

    // Create annotation
    const annotation = new Annotation({
      sessionId,
      userId: req.userId,
      coords,
      text,
      color: color || '#ff0000',
      type: type || 'point',
      metadata: metadata || {}
    });

    await annotation.save();
    await annotation.populate('userId', 'name email');

    await Session.updateOne({ _id: sessionId }, { $addToSet: { annotations: annotation._id } });
    broadcast(req, sessionId, 'annotationCreated', { annotation });

    res.status(201).json({
      success: true,
      message: 'Annotation created successfully',
      data: {
        annotation
      }
    });
  } catch (error) {
    console.error('Create annotation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to create annotation',
      error: errorDetail(error)
    });
  }
};

/**
 * Get annotation by ID
 * GET /api/annotations/:id
 */
export const getAnnotation = async (req, res) => {
  try {
    const { id } = req.params;

    const annotation = await Annotation.findById(id).populate('userId', 'name email');
    const session = annotation && await Session.findById(annotation.sessionId);

    if (!session?.isParticipant(req.userId)) {
      return res.status(404).json({
        success: false,
        message: 'Annotation not found'
      });
    }

    res.json({
      success: true,
      data: {
        annotation
      }
    });
  } catch (error) {
    console.error('Get annotation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get annotation',
      error: errorDetail(error)
    });
  }
};

/**
 * Update annotation
 * PUT /api/annotations/:id
 */
export const updateAnnotation = async (req, res) => {
  try {
    const { id } = req.params;
    const { text, color, type, metadata } = req.body;

    const annotation = await Annotation.findById(id);

    if (!annotation) {
      return res.status(404).json({
        success: false,
        message: 'Annotation not found'
      });
    }

    // Check if user owns the annotation
    if (annotation.userId.toString() !== req.userId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to update this annotation'
      });
    }

    // Update fields
    if (text !== undefined) annotation.text = text;
    if (color !== undefined) annotation.color = color;
    if (type !== undefined) annotation.type = type;
    if (metadata !== undefined) annotation.metadata = metadata;

    annotation.updatedAt = new Date();
    await annotation.save();
    await annotation.populate('userId', 'name email');
    broadcast(req, annotation.sessionId, 'annotationUpdated', { annotation });

    res.json({
      success: true,
      message: 'Annotation updated successfully',
      data: {
        annotation
      }
    });
  } catch (error) {
    console.error('Update annotation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update annotation',
      error: errorDetail(error)
    });
  }
};

/**
 * Delete annotation
 * DELETE /api/annotations/:id
 */
export const deleteAnnotation = async (req, res) => {
  try {
    const { id } = req.params;

    const annotation = await Annotation.findById(id);

    if (!annotation) {
      return res.status(404).json({
        success: false,
        message: 'Annotation not found'
      });
    }

    // Check if user owns the annotation or is session owner
    const session = await Session.findById(annotation.sessionId);
    const isOwner = annotation.userId.toString() === req.userId.toString();
    const isSessionOwner = session && session.owner.toString() === req.userId.toString();

    if (!isOwner && !isSessionOwner) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this annotation'
      });
    }

    await Annotation.findByIdAndDelete(id);
    await Session.updateOne({ _id: annotation.sessionId }, { $pull: { annotations: id } });
    broadcast(req, annotation.sessionId, 'annotationDeleted', { annotationId: id });

    res.json({
      success: true,
      message: 'Annotation deleted successfully'
    });
  } catch (error) {
    console.error('Delete annotation error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete annotation',
      error: errorDetail(error)
    });
  }
};

/**
 * Get annotations by session
 * GET /api/annotations/session/:sessionId
 */
export const getAnnotationsBySession = async (req, res) => {
  try {
    const { sessionId } = req.params;

    const session = await Session.findById(sessionId);
    if (!session?.isParticipant(req.userId)) {
      return res.status(404).json({
        success: false,
        message: 'Session not found'
      });
    }

    const annotations = await Annotation.find({ sessionId })
      .sort({ createdAt: 1 })
      .populate('userId', 'name email');

    res.json({
      success: true,
      data: {
        annotations,
        count: annotations.length
      }
    });
  } catch (error) {
    console.error('Get annotations by session error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get annotations',
      error: errorDetail(error)
    });
  }
};

export default {
  createAnnotation,
  getAnnotation,
  updateAnnotation,
  deleteAnnotation,
  getAnnotationsBySession
};
