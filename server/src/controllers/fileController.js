import FileMetadata from '../models/FileMetadata.js';
import Session from '../models/Session.js';
import { getFileBucket } from '../utils/gridfsStorage.js';
import logger from '../utils/logger.js';
import { errorDetail } from '../middleware/errorHandler.js';

/**
 * A model can be opened by the person who uploaded it and by everyone in a session that uses it
 */
const canReadFile = async (file, userId) => (
  file.uploadedBy.equals(userId) ||
  !!(await Session.exists({
    fileId: file._id,
    $or: [{ owner: userId }, { 'participants.userId': userId }]
  }))
);

/**
 * Upload file (already stored in GridFS by the upload middleware)
 * POST /api/files/upload
 */
export const uploadFile = async (req, res) => {
  const stored = req.file;

  if (!stored) {
    return res.status(400).json({
      success: false,
      message: 'No file was uploaded'
    });
  }

  const discard = () => getFileBucket().delete(stored.gridFsId).catch(error => {
    logger.error('Could not remove rejected upload:', error);
  });

  try {
    if (!stored.size) {
      await discard();
      return res.status(400).json({
        success: false,
        message: 'This file is empty'
      });
    }

    const file = await FileMetadata.create({
      filename: stored.filename,
      originalName: stored.originalName,
      mimeType: stored.mimeType,
      size: stored.size,
      gridFsId: stored.gridFsId,
      uploadedBy: req.userId,
      fileType: stored.fileType
    });

    logger.info(`File uploaded: ${file._id} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`);

    res.status(201).json({
      success: true,
      message: 'File uploaded successfully',
      data: {
        file
      }
    });
  } catch (error) {
    await discard();
    logger.error('File upload error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to save the uploaded file',
      error: errorDetail(error)
    });
  }
};

/**
 * Get file metadata
 * GET /api/files/:id/metadata
 */
export const getFileMetadata = async (req, res) => {
  try {
    const { id } = req.params;

    const fileMetadata = await FileMetadata.findById(id);

    // Same answer for "missing" and "not yours", so ids can't be probed
    if (!fileMetadata || !(await canReadFile(fileMetadata, req.userId))) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    res.json({
      success: true,
      data: {
        file: fileMetadata
      }
    });
  } catch (error) {
    console.error('Get metadata error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get file metadata',
      error: errorDetail(error)
    });
  }
};

/**
 * Stream file
 * GET /api/files/:id/stream
 */
export const streamFile = async (req, res) => {
  try {
    const { id } = req.params;

    // Find file metadata
    const fileMetadata = await FileMetadata.findById(id);

    if (!fileMetadata || !(await canReadFile(fileMetadata, req.userId))) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    const bucket = getFileBucket();

    // Check if file exists in GridFS
    const files = await bucket.find({ _id: fileMetadata.gridFsId }).toArray();
    
    if (files.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'File not found in storage'
      });
    }

    // Set headers
    res.set('Content-Type', fileMetadata.mimeType);
    // encodeURIComponent keeps quotes and non-English characters valid in the header
    res.set('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(fileMetadata.originalName)}`);
    res.set('Content-Length', files[0].length);
    // An uploaded file never changes, so the browser can reuse it when the session is reopened
    res.set('Cache-Control', 'private, max-age=86400, immutable');

    // Stream file
    const downloadStream = bucket.openDownloadStream(fileMetadata.gridFsId);
    
    downloadStream.on('error', (error) => {
      console.error('Stream error:', error);
      if (!res.headersSent) {
        res.status(500).json({
          success: false,
          message: 'Error streaming file'
        });
      } else {
        // Part of the file was already sent: drop the connection so the client sees a failed download
        res.destroy();
      }
    });
    res.on('close', () => downloadStream.destroy());

    downloadStream.pipe(res);
  } catch (error) {
    console.error('Stream file error:', error);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        message: 'Failed to stream file',
        error: errorDetail(error)
      });
    }
  }
};

/**
 * Get user's files
 * GET /api/files/my-files
 */
export const getUserFiles = async (req, res) => {
  try {
    const files = await FileMetadata.find({ uploadedBy: req.userId })
      .sort({ createdAt: -1 });

    res.json({
      success: true,
      data: {
        files,
        count: files.length
      }
    });
  } catch (error) {
    console.error('Get user files error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to get files',
      error: errorDetail(error)
    });
  }
};

/**
 * Delete file
 * DELETE /api/files/:id
 */
export const deleteFile = async (req, res) => {
  try {
    const { id } = req.params;

    const fileMetadata = await FileMetadata.findById(id);
    
    if (!fileMetadata) {
      return res.status(404).json({
        success: false,
        message: 'File not found'
      });
    }

    // Check if user owns the file
    if (fileMetadata.uploadedBy.toString() !== req.userId.toString()) {
      return res.status(403).json({
        success: false,
        message: 'Not authorized to delete this file'
      });
    }

    // Deleting a model that a session still shows would leave that session empty for everyone
    const sessionCount = await Session.countDocuments({ fileId: id });
    if (sessionCount > 0) {
      return res.status(409).json({
        success: false,
        message: `This file is used by ${sessionCount} session${sessionCount > 1 ? 's' : ''}. Delete ${sessionCount > 1 ? 'them' : 'it'} first.`
      });
    }

    // Remove the listing first: if the second step fails, no broken entry is left behind
    await FileMetadata.findByIdAndDelete(id);
    await getFileBucket().delete(fileMetadata.gridFsId).catch(error => {
      logger.error(`Could not remove stored data of file ${id}:`, error);
    });

    res.json({
      success: true,
      message: 'File deleted successfully'
    });
  } catch (error) {
    console.error('Delete file error:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to delete file',
      error: errorDetail(error)
    });
  }
};

export default {
  uploadFile,
  getFileMetadata,
  streamFile,
  getUserFiles,
  deleteFile
};
