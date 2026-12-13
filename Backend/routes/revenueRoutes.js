import express from 'express';
import { verifyToken, authorizeRole } from '../authMiddleware.js';
import {
  listRevenue,
  getRevenueSummary,
  getRevenueBreakdown,
  listRevenueProductOptions,
  createRevenue,
  updateRevenue,
} from '../controllers/revenueController.js';

const router = express.Router();

router.use(verifyToken);

// The super admin's view is oversight only: it spans every farm and reads, but
// the farm manager owns the figures, so the writes stay with them. There is no
// delete - entries are corrected by editing so the record keeps its history.
router.get('/', authorizeRole(['farm_manager', 'super_admin']), listRevenue);
router.get('/summary', authorizeRole(['farm_manager', 'super_admin']), getRevenueSummary);
router.get('/breakdown', authorizeRole(['farm_manager', 'super_admin']), getRevenueBreakdown);
router.get('/products', authorizeRole(['farm_manager', 'super_admin']), listRevenueProductOptions);
router.post('/', authorizeRole(['farm_manager']), createRevenue);
router.put('/:id', authorizeRole(['farm_manager']), updateRevenue);

export default router;
