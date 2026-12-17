// ultraviewer-tool.js - Adion Browse helper for UltraViewer (proprietary exe, not open source)
// Place: D:\Adion Browse\ultraviewer\ultraviewer-tool.js
// Usage (in src/main/index.js):
//   const uv = require('../../ultraviewer/ultraviewer-tool');
//   uv.registerIpc(ipcMain);
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function getUltraViewerPath() {
  const c = [
    path.join(__dirname, 'UltraViewer_Desktop.exe'),
    'C:\\Program Files (x86)\\UltraViewer\\UltraViewer_Desktop.exe',
    'C:\\Program Files\\UltraViewer\\UltraViewer_Desktop.exe'
  ];
  for (const p of c) { try { if (fs.existsSync(p)) return p; } catch {} }
  return null;
}
function launchUltraViewer(args=[]) {
  const exe = getUltraViewerPath();
  if (!exe) return { ok:false, error:'UltraViewer_Desktop.exe not found' };
  try {
    const child = spawn(exe, args, { detached:true, stdio:'ignore', cwd:path.dirname(exe) });
    child.unref();
    return { ok:true, pid:child.pid, path:exe };
  } catch(e){ return { ok:false, error:String(e.message||e) }; }
}
function registerIpc(ipcMain){
  ipcMain.handle('ultraviewer:path', ()=> getUltraViewerPath());
  ipcMain.handle('ultraviewer:launch', (e,args)=> launchUltraViewer(Array.isArray(args)?args:[]));
  ipcMain.handle('ultraviewer:status', async ()=>{
    const exe = getUltraViewerPath();
    return { installed:!!exe, path:exe };
  });
}
module.exports = { getUltraViewerPath, launchUltraViewer, registerIpc };
