const { join } = require('path');

/**
 * @type {import("puppeteer").Configuration}
 */
module.exports = {
  // Store Chrome download in the project cache directory
  cacheDirectory: join(__dirname, '.cache', 'puppeteer'),
};
