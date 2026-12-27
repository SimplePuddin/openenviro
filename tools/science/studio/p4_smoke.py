"""Real Studio HTTP + Chromium smoke. The archived small city only tests the UI."""
import base64
from contextlib import ExitStack
from http.client import HTTPConnection
import hashlib
from pathlib import Path
import os
import sys
from tempfile import TemporaryDirectory
from threading import Thread

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / 'study'))
import workspace

def start_with_queued_imports(server, thread):
    """Queue the initial module burst before accepting the first request."""
    scripts = ('desk.js', 'p4_ui.mjs', 'p2_ui.mjs', 'academy_ui.mjs',
               'facility_map.mjs', 'facility_board.js', 'link_ui.js', 'flow_ui.js')
    with ExitStack() as stack:
        pending = []
        for name in scripts:
            client = HTTPConnection('127.0.0.1', server.server_port, timeout=10)
            stack.callback(client.close)
            client.request('GET', '/' + name, headers={'Host': server.host})
            pending.append((client, name))
        thread.start()
        for client, name in pending:
            response = client.getresponse()
            assert response.status == 200 and response.read() == (HERE / name).read_bytes(), name
    print('Studio PASS | eight queued module requests, exact contents')


def run():
    raw = base64.b64decode((HERE.parent / 'fixtures/p4-city.b64').read_bytes())
    assert hashlib.sha256(raw).hexdigest() == '84e87a5f9e55da9baf95329c8ec8d1fd131bc5c4a2a5ce48a04600d8fb565458'
    with TemporaryDirectory() as folder, workspace.server(Path(folder)) as server:
        desk = server.workspace.desk
        draft = desk.request({'op':'restore-copy','data':base64.b64encode(raw).decode()}, None)
        desk.request({'op':'commit','ticket':draft['ticket'],'confirm':True}, None)
        thread = Thread(target=server.serve_forever, daemon=True)
        try:
            start_with_queued_imports(server, thread)
            with sync_playwright() as api:
                browser = api.chromium.launch(executable_path=os.getenv('OPENENVIRO_BROWSER') or None)
                page = browser.new_page()
                page.set_default_timeout(40000)
                errors = []
                page.on('pageerror', lambda error: errors.append(str(error)))
                page.goto('http://' + server.host + '/#' + server.token)
                page.locator('#deskOpen').click()
                page.locator('#city-recent-0').click()
                page.locator('#city-p4-open').click()
                panel = page.locator('#p4')
                expect(panel).to_have_attribute('data-ready','yes',timeout=40000)
                assert panel.get_attribute('data-trips') == '28'
                assert abs(float(panel.get_attribute('data-total')) - 9737.560304332316) < 1e-7
                page.locator('#city-p4-tab-0').click()
                for mode in ('closed', 'base'):
                    page.locator('#a-mode').select_option(mode)
                    expect(panel).to_have_attribute('data-ready', 'no')
                    assert not panel.get_attribute('data-total')
                    page.locator('#city-p4-run').click()
                    expect(panel).to_have_attribute('data-ready','yes',timeout=40000)
                    if mode == 'closed':
                        assert not panel.get_attribute('data-total')
                    else:
                        assert abs(float(panel.get_attribute('data-total')) - 9737.560304332316) < 1e-7
                assert not errors, errors
                browser.close()
        finally:
            if thread.is_alive():
                server.shutdown()
                thread.join(timeout=10)
                assert not thread.is_alive()
    print('P4 Studio PASS | open, calculate, block closed return, recalculate, close')

if __name__ == '__main__':
    run()
