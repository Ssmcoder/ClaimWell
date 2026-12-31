from server.gateway import dispatch
from server.public import JsonHandler


class handler(JsonHandler):
    max_bytes = 1024
    content_type = 'application/json'
    dispatch = staticmethod(dispatch)
