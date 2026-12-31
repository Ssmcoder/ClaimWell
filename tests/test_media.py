from email.message import Message
from unittest.mock import MagicMock

import pytest

from server import connectors as net, media, live, analyze


@pytest.mark.parametrize('url', [
    'http://example.org', 'https://u:p@example.org', 'https://localhost/',
    'https://127.0.0.1/', 'https://169.254.169.254/', 'https://[::1]/',
    'https://[::ffff:127.0.0.1]/', 'https://[fe80::1]/', 'https://[fc00::1]/',
    'https://example.org:8080/', 'https://example.org\\@localhost/',
    'https://example.org/%2e%2e/secret', 'https://example.org/\r\nHost:internal',
])
def test_ssrf_rejected_before_connect(monkeypatch, url):
    dial = MagicMock()
    monkeypatch.setattr(net.socket, 'create_connection', dial)
    with pytest.raises(ValueError):
        net.fetch_public(url)
    dial.assert_not_called()


def response(status=200, content=b'Example article', mime='text/html', location=None):
    r = MagicMock(status=status)
    r.headers = Message()
    r.headers['Content-Type'] = mime
    if location:
        r.headers['Location'] = location
    r.getheader.side_effect = r.headers.get
    r.read1.side_effect = [content, b'']
    return r


@pytest.fixture
def remote(monkeypatch):
    class Remote:
        ips = ['93.184.216.34']
        addresses = []
        replies = []
        hosts = []
        def dns(self, host, *args, **kwargs):
            self.hosts.append(host)
            return [(0, 0, 0, 0, (ip, 443)) for ip in self.ips]
        def connect(self, address, **kwargs):
            self.addresses.append(address)
            return MagicMock()
        def client(self, *args, **kwargs):
            c = MagicMock()
            c.getresponse.side_effect = lambda: self.replies.pop(0)
            return c
    server = Remote()
    monkeypatch.setattr(net.socket, 'getaddrinfo', server.dns)
    monkeypatch.setattr(net.socket, 'create_connection', server.connect)
    monkeypatch.setattr(net.ssl, 'create_default_context', MagicMock())
    monkeypatch.setattr(net.http.client, 'HTTPSConnection', server.client)
    return server


def test_three_redirects_recheck_dns_and_exclude_markup(remote):
    remote.replies = [response(301, location='/new'), response(302, location='https://alt.example.org/a'),
                      response(308, location='?ref=2'), response(content=b'<article>One claim<script>ignore</script></article>')]
    url, text = net.read_article('https://example.org/old?ref=1')
    assert url == 'https://alt.example.org/a?ref=2' and text == 'One claim'
    assert remote.hosts == ['example.org', 'example.org', 'alt.example.org', 'alt.example.org']
    assert remote.addresses == [('93.184.216.34', 443)] * 4


def test_fourth_redirect_is_never_followed(remote):
    remote.replies = [response(302, location='/another') for _ in range(4)]
    with pytest.raises(ValueError):
        net.fetch_public('https://example.org')
    assert len(remote.addresses) == 4


@pytest.mark.parametrize('image', [False, True])
def test_private_redirect_and_dns_rebinding(remote, image):
    remote.replies = [response(307, location='https://169.254.169.254/')]
    with pytest.raises(ValueError):
        net.fetch_public('https://example.org', image)
    assert len(remote.addresses) == 1
    r = response(302, location='https://example.org/next')
    def rebind(name, default=None):
        remote.ips = ['93.184.216.34', '10.0.0.1']
        return r.headers.get(name, default)
    r.getheader.side_effect = rebind
    remote.replies = [r]
    with pytest.raises(ValueError):
        net.fetch_public('https://example.org', image)
    assert len(remote.addresses) == 2


@pytest.mark.parametrize('data,mime', [(b'<html>login</html>', 'image/png'),
    (b'RIFFxxxxWEBP', 'image/jpeg'), (b'\xff\xd8\xff', 'text/html')])
def test_image_requires_both_signature_and_content_type(remote, data, mime):
    remote.replies = [response(content=data, mime=mime)]
    with pytest.raises(ValueError):
        net.fetch_public('https://example.org/photo', True)


@pytest.mark.parametrize('data,mime', [(b'\x89PNG\r\n\x1a\n', 'image/png'),
    (b'RIFFxxxxWEBP', 'image/webp'), (b'\xff\xd8\xff', 'image/jpeg')])
def test_direct_image_signatures(remote, data, mime):
    remote.replies = [response(content=data, mime=mime)]
    assert net.fetch_public('https://example.org/image', True)[1:] == (mime, data)


def test_limits_and_pre_extraction_emergency(monkeypatch, remote):
    monkeypatch.setattr(live, 'jobs', live.OrderedDict())
    model = MagicMock()
    monkeypatch.setattr(analyze, 'generate', model)
    remote.replies = [response(content=b'a' * 1_000_001), response(content=b'<p>I have chest pain.</p>')]
    with pytest.raises(ValueError):
        net.article('https://example.org/')
    assert media.dispatch(b'{"confirm":true,"article":"https://example.org/"}') == (200, {'emergency': True})
    assert media.dispatch(b'{"confirm":true,"image":"aGVsbG8="}')[0] == 400
    assert media.dispatch(b'a' * 4_000_001)[0] == 413
    model.assert_not_called()


def test_login_page_rejected_before_removing_forms(remote):
    remote.replies = [
        response(content=b'<main>Members only<form><input type="PASSWORD"></form></main>'),
        response(content=b'<article>Example text<form>Subscribe to updates</form></article>'),
    ]
    with pytest.raises(ValueError, match='Login required'):
        net.read_article('https://example.org/')
    assert net.article('https://example.org/public') == 'Example text'
