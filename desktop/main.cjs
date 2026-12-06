const { app, BrowserWindow, net, protocol } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const scheme = 'app';
const origin = `${scheme}://phenomap`;
const dist = path.join(__dirname, 'dist');
const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-src 'none'",
].join('; ');

protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

async function serveApp(request) {
  const url = new URL(request.url);
  if (url.host !== 'phenomap' || request.method !== 'GET') {
    return new Response(null, { status: 404 });
  }

  if (request.headers.get('accept')?.includes('text/html')) {
    const page = await net.fetch(pathToFileURL(path.join(dist, 'index.html')).href);
    return new Response(page.body, {
      headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': contentSecurityPolicy },
    });
  }

  let segments;
  try {
    segments = decodeURIComponent(url.pathname).slice(1).split('/');
  } catch {
    return new Response(null, { status: 400 });
  }
  if (segments.some((segment) => !/^[\w.-]+$/.test(segment) || segment === '.' || segment === '..')) {
    return new Response(null, { status: 404 });
  }

  try {
    return await net.fetch(pathToFileURL(path.join(dist, ...segments)).href);
  } catch {
    return new Response(null, { status: 404 });
  }
}

app.whenReady().then(async () => {
  protocol.handle(scheme, serveApp);
  const window = new BrowserWindow({
    title: 'PhenoMap',
    icon: path.join(dist, 'icon-512.png'),
    width: 1150,
    height: 800,
    minWidth: 360,
    minHeight: 540,
    backgroundColor: '#F4F8F8',
    autoHideMenuBar: true,
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false },
  });

  window.webContents.session.setPermissionRequestHandler((_contents, _permission, reply) => reply(false));
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event) => {
    if (!event.url.startsWith(`${origin}/`)) event.preventDefault();
  });
  await window.loadURL(`${origin}/`);
}).catch((error) => {
  console.error(error);
  app.quit();
});

app.on('window-all-closed', () => app.quit());
