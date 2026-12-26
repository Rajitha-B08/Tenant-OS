import mongoose from "mongoose";

const { Schema } = mongoose;

export const USER_STATUSES = Object.freeze([
  "invited",
  "active",
  "suspended",
  "disabled",
]);

export const userSchema = new Schema(
  {
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      required: true,
      select: false,
    },
    status: {
      type: String,
      enum: USER_STATUSES,
      default: "invited",
      required: true,
    },
    invitedAt: {
      type: Date,
      default: null,
    },
    activatedAt: {
      type: Date,
      default: null,
    },
    lastLoginAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    collection: "users",
    toJSON: {
      transform(_doc, ret) {
        delete ret._id;
        delete ret.__v;
        delete ret.passwordHash;
        return ret;
      },
    },
  }
);

userSchema.index({ email: 1 }, { unique: true });

/**
 * Binds User to an explicit tenant Mongoose connection.
 * Never falls back to mongoose.models (global default connection).
 */
export const getUserModel = (connection) => {
  if (!connection || typeof connection.model !== "function") {
    throw new Error("A valid tenant Mongoose connection is required for User.");
  }
  return connection.models.User || connection.model("User", userSchema, "users");
};
