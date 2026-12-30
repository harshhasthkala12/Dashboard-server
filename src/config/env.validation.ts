import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  PORT: Joi.number().default(5000),

  MONGODB_URI: Joi.string().required(),

  JWT_SECRET: Joi.string().required(),
  JWT_EXPIRES: Joi.string().default('7d'),
  AUTH_ISSUER_SECRET: Joi.string().min(32).required(),
  OTP_HMAC_SECRET: Joi.string()
    .pattern(/^[a-fA-F0-9]{64}$/)
    .invalid(Joi.ref('AUTH_ISSUER_SECRET'))
    .required(),

  FIREBASE_PROJECT_ID: Joi.string().required(),
  FIREBASE_CLIENT_EMAIL: Joi.string().required(),
  FIREBASE_PRIVATE_KEY: Joi.string().required(),
  FIREBASE_STORAGE_BUCKET: Joi.string()
    .pattern(/^(?!gs:\/\/).+$/)
    .required(),
});
