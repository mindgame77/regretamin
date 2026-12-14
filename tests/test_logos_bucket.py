"""Logos are served from the R2 bucket (14 Dec 2026, claude/plans/logos-to-storage.md). Stand-in bucket; no network."""
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_logo_function_and_badge():
    for t in ('launch/functions/_logos/serve.test.mjs', 'launch/edge/card/badge.test.mjs'):
        r = subprocess.run(['node', '--test', os.path.join(ROOT, t)], capture_output=True, text=True)
        assert r.returncode == 0, t + '\n' + r.stdout[-3000:] + r.stderr[-1000:]
