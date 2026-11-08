#!/usr/bin/env python3
"""Read-only, sanitized diagnostics for a locally running Moor Dev instance."""
import json
import os
from pathlib import Path
import re
import stat
import subprocess
import hashlib
import sys
from urllib import error, request

DATA = Path.home() / 'Library/Application Support/com.specdest.moor-dev'
CATEGORIES = ('error', 'failed', 'timeout', 'unauthorized', 'oauth', 'disconnected', 'reconnect')

APP = Path.home() / 'Applications/Moor Dev.app'


def signing_diagnostics():
    """Report safe code-signing metadata without inspecting Keychain credentials."""
    result = {'installed': APP.is_dir()}
    if not result['installed']:
        return result
    for args, key in [(['-dv', '--verbose=4'], 'details'), (['-dr', '-'], 'requirement')]:
        try:
            proc = subprocess.run(['/usr/bin/codesign', *args, str(APP)],
                                  capture_output=True, text=True, timeout=8, check=False)
        except (OSError, subprocess.TimeoutExpired):
            result[key + 'Available'] = False
            continue
        result[key + 'Available'] = proc.returncode == 0
        if proc.returncode != 0:
            continue
        lines = (proc.stderr + '\n' + proc.stdout).splitlines()
        if key == 'details':
            for field in ('Identifier', 'Authority', 'TeamIdentifier'):
                values = [line.split('=', 1)[1] for line in lines if line.startswith(field + '=')]
                if field == 'Authority':
                    result['authorities'] = values[:5]
                else:
                    result[field[0].lower() + field[1:]] = values[0][:180] if values else None
        else:
            requirement = next((line.split('designated => ', 1)[1].strip() for line in lines if 'designated => ' in line), '')
            result['designatedRequirement'] = requirement[:1500]
            result['requirementSHA256'] = hashlib.sha256(requirement.encode()).hexdigest() if requirement else None
    return result



# securityd emits OSStatus codes and trust/ACL reasons. Collect only fixed
# categories/counts; never include log lines, account names or service strings.
SECURITYD_MARKERS = {
    'partition_mentions': ('partition list', 'partition_id', 'partition mismatch', 'partition access'),
    'interaction_required': ('errSecInteractionNotAllowed', 'interaction not allowed'),
    'authorization_denied': ('errSecAuthFailed', 'errSecUserCanceled', 'acl denied', 'authorization denied'),
    'signature_mismatch': ('code requirement failed', 'requirement mismatch', 'signature mismatch'),
    'keychain_locked': ('keychain is locked', 'keychain locked'),
}


def keychain_diagnostics():
    result = {'available': False, 'windowMinutes': 180,
              'categories': {name: 0 for name in SECURITYD_MARKERS},
              'possibleMoorRelevantEvents': 0, 'partitionMentionsWithMoor': 0}
    try:
        completed = subprocess.run([
            '/usr/bin/log', 'show', '--last', '3h', '--style', 'compact',
            '--info', '--predicate',
            'process == "securityd" OR process == "Moor Dev" OR process == "moor"',
        ], capture_output=True, text=True, timeout=18, check=False)
    except (OSError, subprocess.TimeoutExpired):
        result['error'] = 'log_unavailable'
        return result
    if completed.returncode != 0:
        result['error'] = 'log_access_denied_or_unavailable'
        return result
    result['available'] = True
    for line in completed.stdout.splitlines():
        lower = line.lower()
        if not any(word in lower for word in ('keychain', 'credential', 'acl', 'partition', 'security', 'codesign', 'requirement')):
            continue
        if 'moor' in lower or 'com.specdest.moor-dev' in lower:
            result['possibleMoorRelevantEvents'] += 1
            if any(marker in lower for marker in ('partition list', 'partition_id', 'partition mismatch', 'partition access')):
                result['partitionMentionsWithMoor'] += 1
        for name, markers in SECURITYD_MARKERS.items():
            if any(marker.lower() in lower for marker in markers):
                result['categories'][name] += 1
    return result


def api_get(path, token, port):
    req = request.Request(f'http://127.0.0.1:{port}{path}', headers={'X-Moor-Token': token})
    with request.urlopen(req, timeout=5) as response:
        return json.load(response)


def collect():
    signing = signing_diagnostics()
    keychain = keychain_diagnostics()
    token_file = DATA / 'management-token'
    info = token_file.stat()
    if info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600:
        raise ValueError('Moor token ownership or permissions invalid')
    token = token_file.read_text().strip()
    if not re.fullmatch('[0-9a-fA-F]{64}', token):
        raise ValueError('Moor token format invalid')
    port = int((DATA / 'port').read_text().strip())
    if not 1024 <= port <= 65535:
        raise ValueError('Moor port invalid')
    bridge = api_get('/api/bridge', token, port)
    settings = api_get('/api/settings', token, port)
    servers = api_get('/api/servers', token, port)
    config = settings.get('bridge') or {}
    mappings = config.get('agentProfiles') or {}
    if not isinstance(mappings, dict):
        mappings = {}
    output = {
        'signing': signing,
        'keychain': keychain,
        'health': api_get('/api/health', token, port).get('status'),
        'bridge': {
            'enabled': bool(config.get('enabled')),
            'paired': bool(config.get('paired')),
            'deploymentConfigured': bool(config.get('deploymentUrl')),
            'connection': bridge.get('connection'),
            'lastError': bridge.get('lastError'),
            'lastConnectedAtMs': bridge.get('lastConnectedAtMs'),
            'lastMessageAtMs': bridge.get('lastMessageAtMs'),
            'consecutiveFailures': bridge.get('consecutiveFailures'),
            'retryAfterSeconds': bridge.get('retryAfterSeconds'),
            'observedAgentCount': len(bridge.get('observedAgents') or []),
            'assignedAgentCount': len(mappings),
            'observedAgentsAssigned': [
                bool(isinstance(a, dict) and f"{a.get('userId', '')}:{a.get('clientId', '')}" in mappings)
                for a in (bridge.get('observedAgents') or [])[:10]
            ],
        },
        'servers': [
            {'name': s.get('name'), 'status': s.get('status')}
            for s in servers if s.get('name') in ('notion', 'sentry', 'moor_base_mcp')
        ],
    }
    # Do not output raw log lines, paths, arbitrary metadata, or URLs.
    log_counts = {}
    log_dir = DATA / 'logs'
    for s in servers:
        if s.get('name') not in ('notion', 'sentry', 'moor_base_mcp'):
            continue
        server_id = s.get('id')
        if not isinstance(server_id, str) or not re.fullmatch('[a-fA-F0-9-]{36}', server_id):
            continue
        p = log_dir / (server_id + '.log')
        counts = {k: 0 for k in CATEGORIES}
        if p.is_file() and not p.is_symlink():
            with p.open('rb') as stream:
                stream.seek(max(0, p.stat().st_size - 65536))
                lines = stream.read().decode('utf-8', 'replace').splitlines()[-200:]
            for line in lines:
                for category in CATEGORIES:
                    if category in line.lower():
                        counts[category] += 1
        log_counts[s['name']] = counts
    output['recentServerLogCategoryCounts'] = log_counts
    return output


if __name__ == '__main__':
    try:
        print(json.dumps(collect(), indent=2))
    except (OSError, ValueError, TypeError, error.URLError, json.JSONDecodeError) as exc:
        # Never print exception details that may contain local paths or credentials.
        print(json.dumps({'diagnostics': 'unavailable', 'errorType': type(exc).__name__,
                          'signing': signing_diagnostics(),
                          'keychain': keychain_diagnostics()}))
        sys.exit(1)
