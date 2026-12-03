"""Download PDF and Copy for AI say what the page says (Task 1, 3 Dec). Invented data only. No database, no network."""
import os
import subprocess

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def test_pdf_and_copy_match_the_page():
    r = subprocess.run(['node', '--test', os.path.join(ROOT, 'launch', 'js', 'rn-report.test.mjs')], capture_output=True, text=True)
    assert r.returncode == 0, r.stdout[-3000:] + r.stderr[-1000:]
