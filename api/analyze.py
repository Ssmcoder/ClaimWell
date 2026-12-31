from server.analyze import dispatch, MAX_BYTES
from server.public import JsonHandler


class handler(JsonHandler):
    max_bytes = MAX_BYTES
    content_type = 'application/json'
    dispatch = staticmethod(dispatch)
