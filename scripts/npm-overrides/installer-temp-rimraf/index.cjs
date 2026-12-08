const { rm, rmSync } = require('node:fs');

function remove(path, { maxBusyTries }, callback) {
  rm(path, { force: true, recursive: true, maxRetries: maxBusyTries }, callback);
}

function removeSync(path, { maxBusyTries }) {
  rmSync(path, { force: true, recursive: true, maxRetries: maxBusyTries });
}

module.exports = Object.assign(remove, { sync: removeSync });
