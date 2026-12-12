const { existsSync } = require('node:fs');
const { join } = require('node:path');
function audioBrowser(chromium, env = process.env) {
  const windows = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean)
    .flatMap(root => ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe']
      .map(relative => join(root, relative)));
  return [env.CHROMIUM_PATH, ...windows, chromium.executablePath(), '/tmp/chromium', '/usr/lib/chromium/chromium',
    '/usr/bin/chromium', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']
    .find(path => path && existsSync(path));
}
module.exports = { audioBrowser };
