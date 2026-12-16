"""Upload an .aab to Google Play internal testing as a DRAFT release (Play Developer API v3).

Usage: play_upload.py <key.json> <package> <aab> <versionCode> <notes.json>
<notes.json> is a list of {"language": "en-US", "text": "..."} entries (en-US, ja-JP),
written fresh for each release so old notes are never reused.
The release is named "<versionCode> (<version>)" with the version read from app/app.json.
Nothing is rolled out: the release stays a draft until someone publishes it in Play Console.
"""
import json
import os
import sys

import requests
from google.auth.transport.requests import Request
from google.oauth2 import service_account

if len(sys.argv) != 6:
    sys.exit(__doc__)
key, package, aab, version, notes_path = sys.argv[1:6]
app_json = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'app.json')
with open(app_json) as f:
    version_name = json.load(f)['expo']['version']
with open(notes_path) as f:
    notes = json.load(f)
if not notes or not all(n.get('language') and n.get('text') for n in notes):
    sys.exit('notes.json must be a non-empty list of {"language", "text"} entries')
print(f'release {version} ({version_name}), notes:', [n['language'] for n in notes])
creds = service_account.Credentials.from_service_account_file(
    key, scopes=['https://www.googleapis.com/auth/androidpublisher'])
creds.refresh(Request())
h = {'Authorization': f'Bearer {creds.token}'}
base = f'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/{package}'


def ok(r, what):
    if r.status_code >= 300:
        sys.exit(f'{what} failed: {r.status_code} {r.text[:600]}')
    return r.json() if r.text else {}


edit = ok(requests.post(f'{base}/edits', headers=h, json={}), 'create edit')['id']
print('edit', edit)
with open(aab, 'rb') as f:
    up = ok(requests.post(
        f'https://androidpublisher.googleapis.com/upload/androidpublisher/v3/applications/{package}/edits/{edit}/bundles?uploadType=media',
        headers={**h, 'Content-Type': 'application/octet-stream'}, data=f, timeout=900), 'upload bundle')
print('uploaded versionCode', up.get('versionCode'))
if str(up.get('versionCode')) != str(version):
    sys.exit(f'unexpected versionCode {up.get("versionCode")}')

track = ok(requests.put(f'{base}/edits/{edit}/tracks/internal', headers=h, json={
    'track': 'internal',
    'releases': [{'name': f'{version} ({version_name})', 'versionCodes': [str(version)], 'status': 'draft', 'releaseNotes': notes}],
}), 'set internal track')
print('track', track.get('track'), [(r.get('name'), r.get('status')) for r in track.get('releases', [])])
done = ok(requests.post(f'{base}/edits/{edit}:commit', headers=h), 'commit edit')
print('committed edit', done.get('id'))
