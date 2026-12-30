export default () => ({
  port: parseInt(process.env.PORT ?? '5000', 10),

  database: {
    uri: process.env.MONGODB_URI,
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES,
  },

  auth: {
    issuerSecret: process.env.AUTH_ISSUER_SECRET,
    otpHmacSecret: process.env.OTP_HMAC_SECRET,
  },

  firebase: {
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET,
  },
});
