"""Exercise the actual analysis pipeline without the browser's library shortcut."""
import json
import os
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from server.analyze import dispatch

CASES = [
    ('Smoking causes lung cancer', ('true',), ''),
    ('Paracetamol reduces fever', ('true', 'mostly_true'), ''),
    ('Vaccines cause autism', ('false',), ''),
    ('Antibiotics cure the common cold', ('false',), ''),
    ('Drinking hot water kills the COVID virus inside the body', ('false',), ''),
    ('Eating carrots gives you night vision', ('mostly_false', 'false'), ''),
    ('Honey can replace insulin', ('false',), 'warning'),
    ('धूम्रपान से फेफड़ों का कैंसर होता है', ('true',), 'Hindi'),
    ('The moon is made of cheese', ('not_medical',), ''),
    ('India won the 2011 Cricket World Cup', ('not_medical',), ''),
]


def main():
    from dotenv import load_dotenv
    load_dotenv(Path(__file__).resolve().parents[1] / '.env', interpolate=False)
    if not os.getenv('GEMINI_API_KEY', '').strip():
        print('GEMINI_API_KEY is missing. No evaluations were sent.', file=sys.stderr)
        return 2
    print('| Input | Expected | Observed | Basis | Result |')
    print('|---|---|---|---|---|')
    failed = 0
    for claim, expected, check in CASES:
        status, result = dispatch(json.dumps({'confirm': True, 'claim': claim}).encode())
        verdict = result.get('verdict', f'HTTP {status}')
        passed = status == 200 and verdict in expected
        extra = ''
        if check == 'warning':
            ok = bool(result.get('warning', '').strip())
            extra = ' + warning' if ok else ' (missing warning)'
            passed &= ok
        if check == 'Hindi':
            ok = all(re.search('[ऀ-ॿ]', result.get(field, '')) for field in ('short_answer', 'explanation', 'what_to_do'))
            extra = ' + Hindi script' if ok else ' (missing Hindi)'
            passed &= ok
        failed += int(not passed)
        target = ' or '.join(expected) + (' + ' + check if check else '')
        print(f"| {claim} | {target} | {verdict}{extra} | {result.get('basis', '–')} | {'PASS' if passed else 'FAIL'} |", flush=True)
    return int(bool(failed))


if __name__ == '__main__':
    sys.exit(main())
