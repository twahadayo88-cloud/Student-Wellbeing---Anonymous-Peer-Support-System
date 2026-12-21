const { query } = require('../config/db.config');
const AppError = require('../utils/AppError');
const { ROLES } = require('../utils/constants');

async function attachDepartmentScope(req, res, next) {
  if (req.user.role !== ROLES.DEPARTMENT_ADMIN) {
    req.departmentScope = null;
    next();
    return;
  }

  try {
    const [rows] = await query(
      'SELECT department FROM profiles WHERE user_id = ?',
      [req.user.user_id]
    );
    const department = typeof rows[0]?.department === 'string'
      ? rows[0].department.trim()
      : '';
    if (!department) {
      next(AppError.forbidden('Department Admin account has no assigned department.'));
      return;
    }

    req.departmentScope = department;
    next();
  } catch (error) {
    next(error);
  }
}

module.exports = attachDepartmentScope;
