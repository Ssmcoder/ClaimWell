"""Shared, same-origin JSON transport for public Vercel functions."""
import json
from http.server import BaseHTTPRequestHandler


class JsonHandler(BaseHTTPRequestHandler):
    def answer(self, code, body):
        payload = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Cache-Control', 'private, no-store')
        self.send_header('Content-Length', str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        h = self.headers
        origin = h.get('Origin')
        if (origin and origin != 'https://' + h.get('Host', '')) or h.get('Sec-Fetch-Site', 'same-origin') != 'same-origin':
            return self.answer(403, {'error': 'origin'})
        if h.get_content_type() != self.content_type or h.get('X-ClaimWell') != '1':
            return self.answer(415, {'error': 'type'})
        size = h.get('Content-Length', '')
        if ('Transfer-Encoding' in h or len(h.get_all('Content-Length', [])) != 1
                or not size.isdecimal() or len(size) > 8 or not 1 <= int(size) <= self.max_bytes):
            return self.answer(413, {'error': 'size'})
        client = h.get('X-Vercel-Forwarded-For') or h.get('X-Forwarded-For') or self.client_address[0]
        self.answer(*self.dispatch(self.rfile.read(int(size)), client.split(',')[0]))

    def do_GET(self):
        self.answer(405, {'error': 'post_required'})

    def log_message(self, *args):
        pass
