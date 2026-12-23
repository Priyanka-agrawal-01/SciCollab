import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import { 
  uploadFile, 
  getFileMetadata, 
  streamFile, 
  getUserFiles, 
  deleteFile 
} from '../controllers/fileController.js';
import { authenticate } from '../middleware/auth.js';
import { validateObjectId } from '../middleware/validation.js';
import { gridFsStorage, getFileExtension, MODEL_TYPES } from '../utils/gridfsStorage.js';

const router = express.Router();

// Vercel refuses requests over 4.5 MB before they get here
const MAX_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB) || (process.env.VERCEL ? 4 : 100);

const upload = multer({
  storage: gridFsStorage,
  limits: {
    fileSize: MAX_UPLOAD_MB * 1024 * 1024,
    files: 1
  },
  fileFilter: (req, file, cb) => {
    if (MODEL_TYPES[getFileExtension(file.originalname)]) return cb(null, true);
    const error = new Error(`File type not supported. Supported: ${Object.keys(MODEL_TYPES).join(', ')}`);
    error.status = 415;
    cb(error);
  }
}).single('file');

// Turn upload problems into messages the person uploading can act on
const handleUpload = (req, res, next) => {
  if (mongoose.connection.readyState !== 1) {
    return res.status(503).json({
      success: false,
      message: 'Database connection not ready. Please try again in a moment.'
    });
  }

  upload(req, res, (err) => {
    if (err?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({
        success: false,
        message: `File too large. Maximum size is ${MAX_UPLOAD_MB} MB`
      });
    }
    next(err);
  });
};

/**
 * @route   POST /api/files/upload
 * @desc    Upload 3D file
 * @access  Private
 */
router.post('/upload', authenticate, handleUpload, uploadFile);

/**
 * @route   GET /api/files/my-files
 * @desc    Get user's uploaded files
 * @access  Private
 */
router.get('/my-files', authenticate, getUserFiles);

/**
 * @route   GET /api/files/:id/metadata
 * @desc    Get file metadata
 * @access  Private
 */
router.get('/:id/metadata', authenticate, validateObjectId('id'), getFileMetadata);

/**
 * @route   GET /api/files/:id/stream
 * @desc    Stream file content
 * @access  Private
 */
router.get('/:id/stream', authenticate, validateObjectId('id'), streamFile);

/**
 * @route   DELETE /api/files/:id
 * @desc    Delete file
 * @access  Private
 */
router.delete('/:id', authenticate, validateObjectId('id'), deleteFile);

export default router;
