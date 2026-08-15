export default () => ({
  port: parseInt(process.env.PORT ?? '5000', 10),

  database: {
    uri: process.env.MONGODB_URI,
  },

  jwt: {
    secret: process.env.JWT_SECRET,
    expiresIn: process.env.JWT_EXPIRES,
  },

  admin: {
    emails: process.env.ADMIN_EMAILS?.split(',').map((email) => email.trim()) ?? [],
  },

  mail: {
    host: process.env.MAIL_HOST,
    port: Number(process.env.MAIL_PORT),
    user: process.env.MAIL_USER,
    pass: process.env.MAIL_PASS,
    from: process.env.MAIL_FROM,
  },

  otp: {
    expireMinutes: Number(process.env.OTP_EXPIRE_MINUTES),
    resendSeconds: Number(process.env.OTP_RESEND_SECONDS),
  },
});