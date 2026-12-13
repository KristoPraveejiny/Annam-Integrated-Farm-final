import express from 'express';
import { verifyToken, authorizeRole } from '../authMiddleware.js';
import {
  listLivestockExpenses,
  createLivestockExpense,
  updateLivestockExpense,
} from '../controllers/livestockExpenseController.js';

const router = express.Router();

router.use(verifyToken);

// As with crop expenses, the super admin reads every farm but writes none:
// the farm manager owns the figures. Costs are corrected by editing rather
// than deleted, so the spend keeps its history.
router.get('/', authorizeRole(['farm_manager', 'super_admin']), listLivestockExpenses);
router.post('/', authorizeRole(['farm_manager']), createLivestockExpense);
router.put('/:id', authorizeRole(['farm_manager']), updateLivestockExpense);

export default router;
