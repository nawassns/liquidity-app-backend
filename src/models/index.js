const sqlMirror = require('./sqlMirror');

// All 51 SQL-mirrored collections (shared with superadmin & outlet backends).
// Access pattern:  M.users  →  Mongoose model for `sql_users` collection.
module.exports = sqlMirror.models;
module.exports.tableNames = sqlMirror.tableNames;
