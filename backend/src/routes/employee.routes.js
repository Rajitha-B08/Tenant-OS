import express from 'express';
import { authenticate } from '../middleware/auth.middleware.js';
import { requirePermission } from '../middleware/permission.middleware.js';
import { listProgress, createProgress, updateProgress } from '../controllers/progress.controller.js';
const router = express.Router();
router.get('/', authenticate, requirePermission('progress:read'), listProgress);
router.post('/', authenticate, requirePermission('progress:manage'), createProgress);
router.patch('/:id', authenticate, requirePermission('progress:manage'), updateProgress);
export default router;
