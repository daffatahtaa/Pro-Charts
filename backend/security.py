"""Keeps the local API for the app itself.

This API reads and trades on a broker account, so a page from another site must not be able to
drive it from the user's browser. Host names are restricted by TrustedHostMiddleware; this
middleware refuses state-changing requests and WebSockets whose Origin is another site.
"""
from urllib.parse import urlsplit

from starlette.responses import PlainTextResponse

LOCAL_HOSTS = ["localhost", "127.0.0.1"]
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


class SameOriginMiddleware:
    """A request without an Origin header comes from a local program, not a web page."""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "websocket" or (scope["type"] == "http" and scope["method"] not in SAFE_METHODS):
            headers = dict(scope["headers"])
            origin = headers.get(b"origin")
            host = headers.get(b"host", b"").decode("latin-1")
            if origin is not None and urlsplit(origin.decode("latin-1")).netloc != host:
                if scope["type"] == "websocket":
                    await receive()  # websocket.connect
                    await send({"type": "websocket.close", "code": 1008})
                else:
                    await PlainTextResponse("Cross-origin request refused", status_code=403)(scope, receive, send)
                return
        await self.app(scope, receive, send)
