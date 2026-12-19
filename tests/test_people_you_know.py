"""People you know: reading LinkedIn's file and drawing the cell (launch/js/people-you-know.js). The node tests carry the cases."""
import os
import shutil
import subprocess

import pytest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_people_you_know_js():
    r = subprocess.run(["node", "--test", "launch/js/people-you-know.test.mjs"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_the_investors_page_loads_it_before_the_table_script():
    src = open(os.path.join(ROOT, "launch", "build.py"), encoding="utf-8").read()
    assert src.index("people-you-know.js?v=") < src.index("my-investors.js?v=")   # the table asks window.PYK when it draws
    assert "'js/people-you-know.js', 'people-you-know.css'" in src


def test_the_table_shows_two_and_five_years_together_and_no_geo():
    js = open(os.path.join(ROOT, "launch", "js", "my-investors.js"), encoding="utf-8").read()
    assert "'Stage 2y (5y)'" in js and "'Sector 2y (5y)'" in js
    assert "Geo 5y" not in js and "Stage 5y" not in js


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_the_web_check_reads_answers_safely():
    r = subprocess.run(["node", "--test", "launch/functions/api/_li/check.test.mjs"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


def test_nothing_on_the_page_is_marked_unsure():
    js = open(os.path.join(ROOT, "launch", "js", "people-you-know.js"), encoding="utf-8").read()
    css = open(os.path.join(ROOT, "launch", "people-you-know.css"), encoding="utf-8").read()
    assert "not sure" not in js and "Yellow" not in js and "pk-q" not in css


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_the_intro_message_rules():
    r = subprocess.run(["node", "--test", "launch/functions/api/_li/message.test.mjs"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr


@pytest.mark.skipif(shutil.which("node") is None, reason="node is not installed")
def test_the_background_check_handler():
    r = subprocess.run(["node", "--test", "launch/functions/api/_li/run.test.mjs", "launch/functions/api/_li/ping.test.mjs"], cwd=ROOT, capture_output=True, text=True)
    assert r.returncode == 0, r.stdout + r.stderr
