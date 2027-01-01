const jwt = require('jsonwebtoken');

// Token check karta hai
exports.verifyToken = (req, res, next) => {
  const header = req.headers.authorization; // "Bearer <token>"
  const token = header && header.split(' ')[1];

  if (!token) return res.status(401).json({ message: 'No token' });

  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET); // { id, role }
    next();
  } catch {
    res.status(401).json({ message: 'Invalid or expired token' });
  }
};

// Role check karta hai: allowRoles('admin', 'manager')
exports.allowRoles = (...roles) => (req, res, next) => {
  if (!roles.includes(req.user.role)) {
    return res.status(403).json({ message: 'Access denied' });
  }
  next();
};