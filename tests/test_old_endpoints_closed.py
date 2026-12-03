"""Task 2 (3 Dec): the old /api/ready*, /api/research endpoints answer 410 and take no credits. No database, no network."""
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_old_endpoints_are_closed_and_take_no_credits():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'functions', 'api', '_gone.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]
