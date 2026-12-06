import multer from 'multer';

export const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8MB max audio chunk
  },
});
