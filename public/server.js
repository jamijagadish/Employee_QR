const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT || 5500);
const HOST = '127.0.0.1';
const ROOT_DIR = __dirname;

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8'
};

function resolveFilePath(urlPath) {
    const safePath = decodeURIComponent(urlPath.split('?')[0]);
    const requestedPath = safePath === '/' ? '/index.html' : safePath;
    const absolutePath = path.resolve(ROOT_DIR, `.${requestedPath}`);

    if (!absolutePath.startsWith(ROOT_DIR)) {
        return null;
    }

    return absolutePath;
}

const server = http.createServer((request, response) => {
    const filePath = resolveFilePath(request.url || '/');

    if (!filePath) {
        response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
        response.end('Forbidden');
        return;
    }

    fs.readFile(filePath, (error, content) => {
        if (error) {
            const notFound = error.code === 'ENOENT';
            response.writeHead(notFound ? 404 : 500, {
                'Content-Type': 'text/plain; charset=utf-8'
            });
            response.end(notFound ? 'File not found' : 'Server error');
            return;
        }

        const extension = path.extname(filePath).toLowerCase();
        const contentType = MIME_TYPES[extension] || 'application/octet-stream';

        response.writeHead(200, { 'Content-Type': contentType });
        response.end(content);
    });
});

server.listen(PORT, HOST, () => {
    console.log(`Offline server running at http://${HOST}:${PORT}`);
});

server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
        console.error(`Port ${PORT} is already in use. Close the old server or change PORT.`);
        process.exit(1);
    }

    console.error('Server failed to start:', error.message);
    process.exit(1);
});
