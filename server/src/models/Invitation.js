import mongoose from 'mongoose';

const invitationSchema = new mongoose.Schema({
  token: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  sessionId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Session',
    required: true
  },
  invitedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true
  },
  email: {
    type: String,
    trim: true,
    lowercase: true
  },
  role: {
    type: String,
    enum: ['viewer', 'editor'],
    default: 'viewer'
  },
  expiresAt: {
    type: Date,
    required: true,
    index: true
  },
  usedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  usedAt: {
    type: Date
  },
  maxUses: {
    type: Number,
    default: 1 // -1 for unlimited
  },
  usesCount: {
    type: Number,
    default: 0
  },
  isActive: {
    type: Boolean,
    default: true
  },
  metadata: {
    ipAddress: String,
    userAgent: String
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
}, {
  timestamps: true
});

// Index for faster queries
invitationSchema.index({ sessionId: 1, isActive: 1 });
invitationSchema.index({ token: 1, isActive: 1 });

// Method to check if invitation is valid
invitationSchema.methods.isValid = function() {
  if (!this.isActive) return false;
  if (new Date() > this.expiresAt) return false;
  if (this.maxUses > 0 && this.usesCount >= this.maxUses) return false;
  return true;
};

// Use the invitation once. Checked and counted in a single step so a single-use link can't be
// used by two people at the same moment. Resolves to false if it is no longer valid.
invitationSchema.methods.claimUse = async function(userId) {
  const now = new Date();
  const claimed = await this.constructor.findOneAndUpdate(
    {
      _id: this._id,
      isActive: true,
      expiresAt: { $gt: now },
      $or: [{ maxUses: { $lte: 0 } }, { $expr: { $lt: ['$usesCount', '$maxUses'] } }]
    },
    { $inc: { usesCount: 1 }, $set: { usedBy: userId, usedAt: now } },
    { returnDocument: 'after' }
  );
  if (!claimed) return false;

  if (claimed.maxUses > 0 && claimed.usesCount >= claimed.maxUses) {
    await this.constructor.updateOne({ _id: this._id }, { $set: { isActive: false } });
  }
  return true;
};

// Static method to clean expired invitations
invitationSchema.statics.cleanExpired = async function() {
  const result = await this.updateMany(
    { expiresAt: { $lt: new Date() }, isActive: true },
    { $set: { isActive: false } }
  );
  return result;
};

const Invitation = mongoose.model('Invitation', invitationSchema);

export default Invitation;
