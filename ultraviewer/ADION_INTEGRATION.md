# Adion Browse + UltraViewer tool
UltraViewer_Desktop.exe is CLOSED SOURCE - no public source code exists.
This folder gives you an open-source WRAPPER to use it from Adion Browse.

## Files here
- UltraViewer_Desktop.exe + dlls (copied from Program Files, for portable use)
- ultraviewer-tool.js (Electron main helper)

## Wire into Adion Browse (2 min)
1. In src/main/index.js top:
   const uv = require('../../ultraviewer/ultraviewer-tool');
   In setupIPC(): uv.registerIpc(ipcMain);

2. In src/preload/preload.js add:
   ultraviewer: {
     path: ()=> ipcRenderer.invoke('ultraviewer:path'),
     launch: (a)=> ipcRenderer.invoke('ultraviewer:launch', a),
     status: ()=> ipcRenderer.invoke('ultraviewer:status')
   }

3. In renderer (settings/tools page) add button:
   <button id="uvBtn">Open UltraViewer</button>
   uvBtn.onclick = async ()=>{
     const s = await window.api.ultraviewer.status();
     if(!s.installed) return alert('Not found: '+s.path);
     await window.api.ultraviewer.launch();
   };

## Build your own remote tool instead?
If you want full source for a TeamViewer-like tool you own:
- use Electron desktopCapturer + WebRTC (open, no reverse-engineering)
- see: https://www.electronjs.org/docs/api/desktop-capturer
That is the legal clean-room path. Do not decompile UltraViewer.
