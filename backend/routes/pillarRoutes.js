import express from 'express';
import {
  getAllPillars,
  getPillarById,
  createPillar,
  updatePillar,
  deletePillar,
} from '../controllers/pillarController.js';
import { requireAdmin } from '../middleware/requireAdmin.js';

const router = express.Router();

// Public: Get all active heritage pillars
router.get('/', getAllPillars);

// Public: Get pillar by ID
router.get('/:id', getPillarById);

// Admin: Create pillar
router.post('/', requireAdmin, createPillar);

// Admin: Update pillar
router.put('/:id', requireAdmin, updatePillar);

// Admin: Delete pillar
router.delete('/:id', requireAdmin, deletePillar);

export default router;
