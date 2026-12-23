import mongoose from 'mongoose';
import path from 'path';
import crypto from 'crypto';
import { pipeline } from 'stream';

// Formats the 3D viewer can open
export const MODEL_TYPES = {
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.obj': 'model/obj',
  '.ply': 'application/octet-stream',
  '.stl': 'model/stl'
};

export const getFileExtension = (filename) => path.extname(filename || '').toLowerCase();

export const getFileBucket = () => (
  new mongoose.mongo.GridFSBucket(mongoose.connection.db, { bucketName: 'uploads' })
);

// Browsers send file names as UTF-8 but multipart headers are read as Latin-1, which garbles non-English names
export const decodeFileName = (name) => {
  try {
    if ([...name].some(char => char.codePointAt(0) > 0xff)) return name; // already decoded
    return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(name, 'latin1'));
  } catch {
    return name;
  }
};

/**
 * Multer storage that streams uploads straight into GridFS, so a large model never has to fit in memory
 */
export const gridFsStorage = {
  _handleFile(req, file, callback) {
    const originalName = decodeFileName(file.originalname).slice(0, 255);
    const extension = getFileExtension(originalName);
    const mimeType = MODEL_TYPES[extension];
    const filename = crypto.randomBytes(16).toString('hex') + extension;

    const upload = getFileBucket().openUploadStream(filename, {
      metadata: { originalName, mimeType, uploadedBy: req.userId }
    });

    let size = 0;
    file.stream.on('data', (chunk) => { size += chunk.length; });

    pipeline(file.stream, upload, (error) => {
      if (error) {
        // Cancelled or failed upload: remove the chunks that were already written
        upload.abort().catch(() => {});
        callback(error);
        return;
      }
      callback(null, { gridFsId: upload.id, filename, originalName, mimeType, size, fileType: extension.slice(1) });
    });
  },

  // Called by multer when the upload is rejected after it was stored, e.g. because it is too large
  _removeFile(req, file, callback) {
    if (!file.gridFsId) return callback(null);
    getFileBucket().delete(file.gridFsId).then(() => callback(null), callback);
  }
};
