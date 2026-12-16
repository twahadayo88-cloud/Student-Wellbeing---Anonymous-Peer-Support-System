const { Router } = require('express');
const { protect } = require('../../middleware/auth.middleware');
const { query } = require('../../config/db.config');
const asyncHandler = require('../../utils/asyncHandler');
const AppError = require('../../utils/AppError');

const router = Router();
router.use(protect);

router.get('/', asyncHandler(async (req, res) => {
  const [rows] = await query(
    'SELECT id, type, message, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50',
    [req.user.user_id]
  );
  res.status(200).json({ success: true, data: rows });
}));

router.patch('/read-all', asyncHandler(async (req, res) => {
  await query('UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0', [req.user.user_id]);
  res.status(200).json({ success: true });
}));

router.patch('/:id/read', asyncHandler(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw AppError.badRequest('Invalid notification ID.');
  await query('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?', [id, req.user.user_id]);
  res.status(200).json({ success: true });
}));

module.exports = router;
