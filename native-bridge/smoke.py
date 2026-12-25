"""Drive a disposable Pi TUI and built Pi Web; no model request or real chat."""
import base64
import http.client
import json
import os
import pty
import re
import secrets
import select
import signal
import subprocess
import sys
import tempfile
import threading
import time
from pathlib import Path

STAGE, MIRROR = (Path(arg).resolve() for arg in sys.argv[1:3])
ORIGIN = 'http://127.0.0.1:30143'
SID = '12345678-1234-4abc-9def-987654321012'
PASSWORD = secrets.token_urlsafe(20)
AUTH = 'Basic ' + base64.b64encode(f'pi:{PASSWORD}'.encode()).decode()


def request(path, data=None, auth=True, origin=ORIGIN):
    headers = {'Origin': origin}
    if auth:
        headers['Authorization'] = AUTH
    if data is not None:
        headers['Content-Type'] = 'application/json'
        data = json.dumps(data).encode()
    connection = http.client.HTTPConnection('127.0.0.1', 30143, timeout=12)
    connection.request('GET' if data is None else 'POST', path, body=data, headers=headers)
    return connection.getresponse()


def stop(process):
    if process and process.poll() is None:
        os.killpg(process.pid, signal.SIGTERM)
        try:
            process.wait(timeout=4)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL)
            process.wait(timeout=3)


def assert_status(path, status, **kwargs):
    with request(path, **kwargs) as response:
        assert response.status == status, (path, response.status, response.read())


with tempfile.TemporaryDirectory(prefix='rex-native-smoke-') as folder:
    temp = Path(folder)
    for name in ('agent', 'project'):
        (temp / name).mkdir()
    received = temp / 'received.txt'
    hook = temp / 'capture.ts'
    hook.write_text('import { writeFileSync } from "node:fs"; export default function(pi) {'
                    'pi.on("input", async (event) => { writeFileSync(' + json.dumps(str(received)) +
                    ', event.text); return { action: "handled" }; }); }')
    env = {**os.environ, 'PI_CODING_AGENT_DIR': str(temp / 'agent'),
           'REX_NATIVE_OWNER_DIR': str(temp / 'owners'), 'REX_NATIVE_MIRROR_DIST': str(MIRROR / 'dist'),
           'PI_WEB_PASSWORD': PASSWORD, 'PI_OFFLINE': '1', 'NEXT_TELEMETRY_DISABLED': '1'}
    seed = temp / 'deep-session.jsonl'
    timestamp = '2026-01-01T00:00:00.000Z'
    entries = [{'type': 'session', 'version': 3, 'id': SID, 'timestamp': timestamp, 'cwd': str(temp / 'project')}]
    for i in range(9000):
        entries.append({'type': 'custom', 'customType': 'smoke-test', 'id': f'{i:08x}',
                        'parentId': f'{i - 1:08x}' if i else None, 'timestamp': timestamp,
                        'data': 'x' * (1_000_000 if i == 8999 else 18_000 if i >= 8700 else 0)})
    entries.append({'type': 'message', 'id': 'latest', 'parentId': f'{8999:08x}', 'timestamp': timestamp,
                    'message': {'role': 'user', 'content': 'Recent transcript marker'}})
    seed.write_text(''.join(json.dumps(entry) + '\n' for entry in entries))
    master, slave = pty.openpty()
    native = subprocess.Popen(['pi', '--no-extensions', '-e', str(MIRROR / 'extensions/mirror-server.ts'),
                               '-e', str(hook), '--session', str(seed)], cwd=temp / 'project',
                              env={**env, 'REX_BLOCK': 'block:test-pty', 'TERM': 'xterm-256color'},
                              stdin=slave, stdout=slave, stderr=slave, start_new_session=True)
    os.close(slave)
    output = bytearray()
    web = None
    owner = temp / 'owners' / f'{SID}.{native.pid}.json'
    with (temp / 'web.log').open('w+') as log:
        try:
            deadline = time.monotonic() + 12
            while time.monotonic() < deadline:
                if select.select([master], [], [], .1)[0]:
                    output.extend(os.read(master, 65536))
                if owner.exists() and json.loads(owner.read_text()).get('port'):
                    break
            else:
                raise AssertionError(f'Native mirror did not register (output: {output[-2000:]!r})')
            print('Native owner registered', flush=True)
            # Do not let terminal backpressure stall native Pi while testing the phone side.
            def drain():
                try:
                    while True:
                        data = os.read(master, 65536)
                        if not data:
                            return
                        output.extend(data)
                except OSError:
                    pass
            threading.Thread(target=drain, daemon=True).start()
            web = subprocess.Popen(['node', 'bin/pi-web.js', '--hostname', '127.0.0.1', '--port', '30143', '--no-open'],
                                   cwd=STAGE, env=env, stdout=log, stderr=log, start_new_session=True)
            deadline = time.monotonic() + 12
            while time.monotonic() < deadline:
                try:
                    with request('/api/rex-native/' + SID) as response:
                        if response.status == 200:
                            spec = json.load(response)
                            break
                except OSError:
                    time.sleep(.2)
            else:
                raise AssertionError('Staged Pi Web did not answer')
            path = spec['path']
            assert spec['owned'] and path, spec
            print('Picker resolves native owner', flush=True)
            assert_status(path, 401, auth=False)
            assert_status(path, 403, origin='http://other.invalid')
            assert_status(f'/api/agent/{SID}/events', 409)
            assert_status(f'/api/agent/{SID}', 409, data={'type': 'get_state'})
            assert_status('/api/rex-native/' + SID + '/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 409)
            print('Duplicate runtime, unauthorized origin, and stale URL refused', flush=True)
            with request(path) as response:
                html = response.read().decode()
                assert response.status == 200 and path in html and 'manifest' not in html
            asset = re.search(r'\bsrc="([^"]+\.js)"', html)
            assert asset is not None
            with request(asset[1]) as response:
                js = response.read().decode()
                assert response.status == 200 and 'new RexRelaySocket()' in js
            print('Mirror index and entry bundle load', flush=True)
            channel = path + '/stream?client=abcabcab-1234-4abc-9def-987654321012'
            with request(channel) as stream:
                assert stream.status == 200 and stream.readline() == b'event: ready\n'
                stream.readline()
                stream.readline()
                assert b'webui_state' in stream.readline()
                while True:
                    line = stream.readline()
                    assert line, 'Mirror closed before delivering state_sync'
                    if not line.startswith(b'data: {'):
                        continue
                    frame = json.loads(line[6:])
                    if frame.get('event') == 'state_sync':
                        break
                recent = frame['payload']['entries']
                assert 1 < len(recent) < 600
                assert any(entry.get('message', {}).get('content') == 'Recent transcript marker' for entry in recent)
                assert all(entry['id'] != f'{8999:08x}' for entry in recent)
                assert len(line) < 4 * 1024 * 1024
                assert frame['payload']['tree'] == []
                assert native.poll() is None
                print('Deep session synced without its branch tree; posting test message', flush=True)
                assert_status(channel, 204, data={'type': 'req', 'id': 'probe', 'method': 'prompt',
                                                  'params': {'message': 'bridge delivery smoke'}})
                deadline = time.monotonic() + 5
                while time.monotonic() < deadline and not received.exists():
                    time.sleep(.05)
                assert received.is_file() and received.read_text() == 'bridge delivery smoke'
            with request('/api/agent/debug?session=' + SID) as response:
                debug = json.load(response)
                assert not any(row['sessionId'] == SID and row['state'] == 'alive' for row in debug['sessions'])
            print('Browser prompt reached the existing Pi; no Pi Web runtime was created.', flush=True)
        except BaseException:
            log.seek(0)
            print(log.read()[-4000:])
            raise
        finally:
            stop(web)
            stop(native)
            os.close(master)
