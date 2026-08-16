import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  PORT: Joi.number().default(5000),

  MONGODB_URI: Joi.string().required(),

  JWT_SECRET: Joi.string().required(),
  JWT_EXPIRES: Joi.string().default('7d'),

  ADMIN_EMAILS: Joi.string().required(),

  MAIL_HOST: Joi.string().required(),
  MAIL_PORT: Joi.number().required(),
  MAIL_USER: Joi.string().required(),
  MAIL_PASS: Joi.string().required(),
  MAIL_FROM: Joi.string().required(),

  OTP_EXPIRE_MINUTES: Joi.number().default(5),
  OTP_RESEND_SECONDS: Joi.number().default(60),

  FIREBASE_PROJECT_ID: Joi.string().required(),
  FIREBASE_CLIENT_EMAIL: Joi.string().required(),
  FIREBASE_PRIVATE_KEY: Joi.string().required(),
  FIREBASE_STORAGE_BUCKET: Joi.string()
    .pattern(/^(?!gs:\/\/).+$/)
    .required(),
});
