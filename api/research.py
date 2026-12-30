from http.server import BaseHTTPRequestHandler
import json
from server.gateway import dispatch

class handler(BaseHTTPRequestHandler):
    def answer(self, code, body):
        payload=json.dumps(body,ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header('Content-Type','application/json; charset=utf-8')
        self.send_header('Cache-Control','private, no-store')
        self.send_header('Content-Length',str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_POST(self):
        h=self.headers
        origin=h.get('Origin')
        if (origin and origin!='https://'+h.get('Host','')) or h.get('Sec-Fetch-Site','same-origin')!='same-origin':
            return self.answer(403,{'error':'origin'})
        if h.get_content_type()!='application/json' or h.get('X-ClaimWell')!='1':
            return self.answer(415,{'error':'type'})
        size=h.get('Content-Length','')
        if not size.isdecimal() or len(size)>4 or not 1<=int(size)<=1024:
            return self.answer(413,{'error':'size'})
        client=h.get('X-Vercel-Forwarded-For') or h.get('X-Forwarded-For') or self.client_address[0]
        self.answer(*dispatch(self.rfile.read(int(size)),client.split(',')[0]))

    def do_GET(self):
        self.answer(405,{'error':'post_required'})

    def log_message(self,*args):
        pass
