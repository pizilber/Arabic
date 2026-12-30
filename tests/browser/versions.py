"""Which version of the app is on his phone now."""

import pathlib
import subprocess

ROOT = pathlib.Path(__file__).parent.parent.parent


def git(*args):
    return subprocess.run(['git', *args], cwd=ROOT, capture_output=True)


def live():
    """The version that the site shows: main on GitHub. A copy of the repository may know it under another name."""
    known = (name for name in ('origin/main', 'main') if not git('rev-parse', '--verify', '--quiet', name).returncode)
    return next(known, 'HEAD')
